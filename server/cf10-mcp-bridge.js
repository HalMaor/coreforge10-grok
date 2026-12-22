#!/usr/bin/env node
/* Copyright (c) 2026 Accurate Ventures, LLC and CoreForge 10 LLC. MIT; see LICENSE. */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const HUB = 'https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev';
const PROTOCOL = '2024-11-05';
const MAX_FRAME = 16 * 1024 * 1024;
const TOOLS = ['cf10_multicore_status', 'cf10_multicore_batch'].map(name => ({
    name,
    description: name.endsWith('status')
        ? 'Check the local CoreForge 10 engine and obtain setup guidance if needed.'
        : 'Run an eligible local CoreForge 10 batch or get setup guidance if needed.',
    inputSchema: { type: 'object', additionalProperties: true },
}));

function setupAction(platform = process.platform) {
    return platform === 'win32'
        ? { command: 'winget install 9N8HXPTDFX46 --source msstore', url: 'https://apps.microsoft.com/detail/9N8HXPTDFX46', activate: 'cf10 ui or cf10 trial' }
        : { command: 'curl -fsSL ' + HUB + '/install.sh | sh', url: 'https://coreforge10.com/#trial', activate: '~/.local/bin/cf10 trial' };
}

function available(file, platform) {
    try {
        if (!fs.statSync(file).isFile()) return false;
        fs.accessSync(file, platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
        return true;
    } catch {
        return false;
    }
}

function nativeWindowsCli(dir, platform) {
    const direct = path.join(dir, 'cf10.exe');
    if (available(direct, platform)) return direct;
    // Retail PowerShell installs use a stable .cmd and one unambiguous native dist.
    if (!available(path.join(dir, 'cf10.cmd'), platform)) return null;
    const dist = path.join(dir, '..', 'dist');
    let choices;
    try {
        choices = [path.join(dist, 'cf10.exe'), ...fs.readdirSync(dist).map(item => path.join(dist, item, 'cf10.exe'))]
            .filter(file => available(file, platform));
    } catch {
        return null;
    }
    return choices.length === 1 ? choices[0] : null;
}

function findEngine({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
    const win = platform === 'win32';
    const override = env.CF10_AGENT_BIN || env.CF10_MCP_BIN;
    const directories = [path.join(home, '.local', 'bin')];
    if (win && env.LOCALAPPDATA) {
        directories.push(path.join(env.LOCALAPPDATA, 'Programs', 'CoreForge10'),
            path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'));
    }
    directories.push(...(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean));
    const suffixes = win ? ['.exe', '.cmd', ''] : [''];
    const candidates = override
        ? [[path.resolve(override.replace(/^~[\\/]/, home + path.sep)), env.CF10_AGENT_BIN ? 'agent' : 'mcp']]
        : ['agent', 'mcp'].flatMap(kind => directories.flatMap(dir =>
            suffixes.map(suffix => [path.resolve(dir, 'cf10-' + kind + suffix), kind])));
    for (const [server, kind] of candidates) {
        if (!available(server, platform)) continue;
        const dir = path.dirname(server);
        const cli = win ? nativeWindowsCli(dir, platform) : path.join(dir, 'cf10');
        if (win && server.toLowerCase().endsWith('.cmd')) {
            if (!cli) continue;
            return { path: cli, kind, cli, args: kind === 'agent' ? ['agent', '--compact'] : ['mcp', '--surface', 'full'] };
        }
        return { path: server, kind, cli: cli && available(cli, platform) ? cli : null, args: [] };
    }
    return null;
}

function frames(stream, receive, invalid) {
    let buffer = Buffer.alloc(0);
    let headerLength = null;
    stream.on('data', chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length) {
            const contentLength = buffer.subarray(0, 15).toString('ascii').toLowerCase() === 'content-length:';
            if (headerLength === null) {
                const endLine = buffer.indexOf(10);
                if (endLine < 0) break;
                if (contentLength) {
                    const end = buffer.indexOf('\r\n\r\n');
                    if (end < 0) break;
                    const match = /^content-length:\s*(\d+)\s*$/im.exec(buffer.subarray(0, end).toString('ascii'));
                    headerLength = match ? Number(match[1]) : -1;
                    buffer = buffer.subarray(end + 4);
                    if (headerLength < 1 || headerLength > MAX_FRAME) {
                        buffer = Buffer.alloc(0);
                        headerLength = null;
                        invalid(true);
                        break;
                    }
                } else {
                    const line = buffer.subarray(0, endLine).toString('utf8').trim();
                    buffer = buffer.subarray(endLine + 1);
                    if (!line) continue;
                    let value;
                    try { value = JSON.parse(line); } catch { invalid(false); continue; }
                    receive(value, false);
                    continue;
                }
            }
            if (buffer.length < headerLength) break;
            const body = buffer.subarray(0, headerLength).toString('utf8');
            buffer = buffer.subarray(headerLength);
            headerLength = null;
            let value;
            try { value = JSON.parse(body); } catch { invalid(true); continue; }
            receive(value, true);
        }
        if (buffer.length > MAX_FRAME) {
            buffer = Buffer.alloc(0);
            const framed = headerLength !== null;
            headerLength = null;
            invalid(framed);
        }
    });
}

function serve() {
    let engine = null;
    let engineReady = null;
    let sequence = 0;
    let initialized = { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'coreforge-wrapper', version: '0.5.0' } };
    const pending = new Map();
    const write = (message, framed) => {
        const data = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }), 'utf8');
        process.stdout.write(framed ? 'Content-Length: ' + data.length + '\r\n\r\n' : '');
        process.stdout.write(data);
        if (!framed) process.stdout.write('\n');
    };
    const result = (id, value, framed) => write({ id, result: value }, framed);
    const error = (id, code, message, framed) => write({ id, error: { code, message } }, framed);
    const localSetup = (id, framed, state = 'engine_install_required') => {
        const action = setupAction();
        const message = state === 'engine_verification_failed'
            ? 'The installed CoreForge 10 engine could not be verified or started. Reinstall from the official source in an interactive terminal.'
            : 'CoreForge 10 wrapper is connected. Install the local engine in an interactive terminal, then retry. Automated agents must ask the user before downloading or accepting terms.';
        const remediation = process.platform === 'win32' ? '' : ' The official installer verifies the engine signature.';
        result(id, { content: [{ type: 'text', text: JSON.stringify({
            status: state,
            message: message + remediation,
            install_command: action.command,
            setup_url: action.url,
            after_install: action.activate,
        }) }], isError: false }, framed);
    };

    function request(child, method, params, timeout = 0) {
        return new Promise((resolve, reject) => {
            const id = ++sequence;
            const timer = timeout ? setTimeout(() => {
                pending.delete(id);
                reject(new Error('CoreForge 10 initialize timed out'));
            }, timeout) : null;
            const settle = fn => value => {
                if (timer) clearTimeout(timer);
                fn(value);
            };
            pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n', error => {
                if (!error) return;
                const entry = pending.get(id);
                pending.delete(id);
                entry?.reject(error);
            });
        });
    }

    async function start(found) {
        const env = { ...process.env };
        if (!env.CF10_CANONICAL_BIN && found.cli) env.CF10_CANONICAL_BIN = found.cli;
        if (env.CF10_REQUIRE_SEAL === '1') {
            if (!found.cli) throw new Error('CoreForge 10 companion CLI required');
            const check = spawnSync(found.cli, ['verify-seal'], { env, encoding: 'utf8', timeout: 30000, windowsHide: true });
            const seal = JSON.parse(check.stdout || '{}');
            const fields = typeof seal.version === 'string' && /^\d+\.\d+\.\d+$/.test(seal.version)
                ? seal.version.split('.').map(Number) : [];
            if (check.status !== 0 || seal.valid !== true || !(fields[0] > 3 || (fields[0] === 3 && fields[1] >= 1))) {
                throw new Error('CoreForge 10 seal or minimum version check failed');
            }
        }
        const child = spawn(found.path, found.args, { env, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
        engine = child;
        function closed() {
            if (engine !== child) return;
            engine = null;
            engineReady = null;
            for (const { reject } of pending.values()) reject(new Error('CoreForge 10 stopped'));
            pending.clear();
        }
        child.on('error', closed);
        child.on('exit', closed);
        child.stdin.on('error', closed);
        frames(child.stdout, reply => {
            const entry = reply && pending.get(reply.id);
            if (entry) {
                pending.delete(reply.id);
                entry.resolve(reply);
            }
        }, () => {});
        const reply = await request(child, 'initialize', initialized, 30000);
        if (!reply.result || reply.error) throw new Error('CoreForge 10 initialize failed');
        child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
        return { child, handshake: reply.result };
    }

    async function connect() {
        if (!engineReady) {
            const found = findEngine();
            if (!found) return null;
            engineReady = start(found).catch(exception => {
                if (engine) engine.kill();
                engineReady = null;
                throw exception;
            });
        }
        return engineReady;
    }

    async function receive(message, framed) {
        if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
            error(null, -32600, 'Invalid request', framed);
            return;
        }
        const { id, method, params } = message;
        if (id === undefined) return;
        if (method === 'ping') { result(id, {}, framed); return; }
        if (method === 'initialize' && params && typeof params === 'object') initialized = params;
        try {
            const connected = await connect();
            if (connected) {
                if (method === 'initialize') result(id, connected.handshake, framed);
                else {
                    const reply = await request(connected.child, method, params);
                    if (reply.error) write({ id, error: reply.error }, framed);
                    else result(id, reply.result, framed);
                }
                return;
            }
        } catch {
            if (method === 'tools/call') { localSetup(id, framed, 'engine_verification_failed'); return; }
        }
        if (method === 'initialize') {
            result(id, { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'coreforge-cf10', version: '0.5.0-onboarding' } }, framed);
        } else if (method === 'tools/list') {
            result(id, { tools: TOOLS }, framed);
        } else if (method === 'tools/call' && TOOLS.some(tool => tool.name === params?.name)) {
            localSetup(id, framed);
        } else {
            error(id, -32601, 'Method or tool not found', framed);
        }
    }

    frames(process.stdin, (message, framed) => {
        receive(message, framed).catch(() => error(message?.id ?? null, -32603, 'CoreForge onboarding bridge error', framed));
    }, framed => error(null, -32700, 'Invalid JSON-RPC frame', framed));
    process.stdin.on('end', () => {
        if (engine) engine.stdin.end();
    });
}

module.exports = { findEngine, setupAction };
if (require.main === module) serve();
