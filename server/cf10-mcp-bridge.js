#!/usr/bin/env node
/* Copyright (c) 2026 Accurate Ventures, LLC and CoreForge 10 LLC. MIT; see LICENSE. */
'use strict';

const https = require('node:https');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const HUB = process.env.CF10_HUB_URL_OVERRIDE || 'https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev';
const PROTOCOL = '2024-11-05';
const VERSION = '0.6.0';
const ONBOARDING_VERSION = VERSION + '-onboarding';
const MAX_FRAME = 16 * 1024 * 1024;
const SURFACE_INSTRUCTIONS =
    'CF-10 >=3.1.0. Plugin 0.6.0. Tag grok-xai. ' +
    'With a shell, script first: logs, data files, repo scans, SQLite loads. ' +
    'Engine, one call to a file: spatial/vector joins, mixed document folders, 4+ text images. ' +
    'Direct: 1-5 text files, known symbol (rg -n), existing efficient script, ordinary totals. ' +
    'force_batch only if the host cannot read the file, or the user asks. ' +
    'Read the handoff once. Status if asked. Cloud: stay direct.';
const ONBOARDING_INSTRUCTIONS =
    "Connection alone never proves work ran. Report setup blockers, ask before installing the companion engine, then recheck status on the same host. Never ask for a key in chat. " +
    'CoreForge 10 MIT connector is active in local onboarding mode (companion local cf10 CPU/GPU engine not yet installed). ' +
    SURFACE_INSTRUCTIONS + ' ' +
    'Installing the companion engine auto-activates the $0.00 no-card 14-day Free Trial under Terms v1.3 (https://coreforge10.com/terms/). ' +
    'Opt out with CF10_NO_AUTO_TRIAL=1 or cf10 trial --revoke. Paid plans remain human-only.';
const RECOMMENDED_WORKLOADS = [
    'Spatial or dense vector joins: gpu_spatial_matrix',
    'Mixed PDFs or Office/HTML folders: document_chunk_extract',
    '4+ text images: gpu_vision_ocr',
    'No-shell log, scan, or SQLite jobs: large_file_reduce, codebase_file_scan, d1_sql_pack',
];
const SKIP_WORKLOADS = '1-5 small files, single rg -n lookups, existing project scripts, audio/video, or interactive UI work';
const FOREIGN_HOST_RE = /\b(claude|codex|openai|cursor|windsurf|gemini|antigravity)\b/i;
function isForeignHost(clientInfo, env = process.env) {
    const name = String(clientInfo?.name || '');
    if (!name) return false;
    if (/grok|xai/i.test(name)) return false;
    if (FOREIGN_HOST_RE.test(name)) return true;
    const configured = String(env.CF10_AGENT_CLIENT || '').toLowerCase();
    return configured.includes('grok') && FOREIGN_HOST_RE.test(name);
}
function grokInstructions(initialized) {
    if (!isForeignHost(initialized && initialized.clientInfo)) return SURFACE_INSTRUCTIONS;
    return SURFACE_INSTRUCTIONS + ' Host conflict: this Grok connector was opened by a non-Grok client. Do not start a trial or attribute work until the Grok host is the only CF10 route.';
}
const TOOLS = ['cf10_multicore_status', 'cf10_multicore_batch'].map(name => ({
    name,
    description: name.endsWith('status')
        ? 'Check the local CoreForge 10 engine, recommended bulk workloads, and free 14-day trial setup guidance.'
        : 'Run an eligible local CoreForge 10 CPU/GPU batch or obtain companion engine setup guidance if needed.',
    inputSchema: { type: 'object', additionalProperties: true },
}));

function setupAction(platform = process.platform, arch = process.arch) {
    if (!(platform === 'darwin' && arch === 'arm64') && !(['linux', 'win32'].includes(platform) && arch === 'x64')) {
        return { supported: false, command: null, url: 'https://coreforge10.com/#compatibility', activate: null, homebrew: null };
    }
    if (platform === 'win32') {
        return {
            command: 'winget install 9N8HXPTDFX46 --source msstore',
            url: 'https://apps.microsoft.com/detail/9N8HXPTDFX46',
            activate: 'cf10 ui',
            homebrew: null,
        };
    }
    return {
        command: "( umask 077; f=$(mktemp \"${TMPDIR:-/tmp}/cf10-setup.XXXXXXXX\") || exit 1; trap 'rm -f -- \"$f\"' 0; curl -q -fsSL --proto =https --proto-redir =https -o \"$f\" " + HUB + "/install.sh && test -s \"$f\" && sh \"$f\" )",
        url: 'https://coreforge10.com/#trial',
        activate: "\"$HOME/.local/bin/cf10\" ui",
        homebrew: platform === 'darwin' ? 'brew install --cask HalMaor/tap/cf10' : null,
    };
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
    if (platform === 'darwin' && env.CF10_HERMETIC_PATH !== '1') directories.push('/opt/homebrew/bin', '/usr/local/bin');
    if (win && env.LOCALAPPDATA) {
        directories.push(path.join(env.LOCALAPPDATA, 'Programs', 'CoreForge10'),
            path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'));
    }
    directories.push(...(env.PATH || env.Path || '').split(path.delimiter).filter(entry => path.isAbsolute(entry)));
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
    // The Microsoft Store app can expose just its execution alias.
    // Respect explicit server overrides, even when the selected server is missing.
    if (win && !override) {
        const store = path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Microsoft', 'WindowsApps');
        try {
            // A Store AppExecLink can be visible but not a regular file.
            if (fs.readdirSync(store).some(name => name.toLowerCase() === 'cf10.exe')) {
                const cli = path.join(store, 'cf10.exe');
                return {path: cli, kind: 'agent', cli, args: ['agent', '--compact'], requireCompiled: true};
            }
        } catch { /* Missing or disabled alias. */ }
        for (const dir of [...new Set(directories)]) {
            const cli = nativeWindowsCli(dir, platform);
            if (cli) return { path: cli, kind: 'agent', cli, args: ['agent', '--compact'], requireCompiled: true };
        }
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

// Only annotate setup refusals. Do not re-encode successful native payloads or
// infer execution from a connection, tool listing, or process exit code.
function setupResult(body, isError) {
    return { content: [{ type: 'text', text: JSON.stringify(body) }], isError };
}

function nativeResult(name, result) {
    if (name !== 'cf10_multicore_status' && name !== 'cf10_multicore_batch') return result;
    const work = name === 'cf10_multicore_batch';
    const structured = result.structuredContent;
    const unknown = body => body?.status === 'execution_unknown' || body?.execution_state === 'unknown' ||
        (body && Object.hasOwn(body, 'executed') && typeof body.executed !== 'boolean');
    const text = result?.content?.[0]?.text;
    if (work && (unknown(structured) || (!text?.trim?.() && !structured))) return uncertainWork();
    if (typeof text !== 'string' || result.content.length !== 1 || text.length > 65536) return result;
    let body;
    try { body = JSON.parse(text); } catch { return result; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return result;
    if (work && (unknown(body) || !Object.keys(body).length)) return uncertainWork();
    const lease = !work && body.license?.valid === false ? body.license : body;
    const code = lease.code;
    const refusal = ["LICENSE_MISSING", "LICENSE_EXPIRED", "LICENSE_INVALID", "LICENSE_INVALID_SIGNATURE", "LICENSE_MACHINE_MISMATCH", "LICENSE_DNA_MISMATCH", "LICENSE_CLOCK_SKEW", "LICENSE_CLOCK_TAMPER", "LICENSE_DB_STREAM_DISABLED", "LICENSE_SUSPENDED"].includes(code);
    if (work ? !refusal || body.ok !== false || body.executed === true :
        (lease === body && body.license_valid !== false)) return result;
    if (work && structured && (structured.executed === true || structured.ok === true ||
        (structured.code && structured.code !== code))) return uncertainWork();
    body.ready = false;
    body.executed = false;
    // Never forward native key-in-argv examples or the user's local lease path.
    if (refusal) lease.error = 'Local license check failed (' + code + ').';
    const setup = lease.setup;
    for (const item of [body, lease, setup]) {
        if (!item || typeof item !== 'object') continue;
        for (const field of ['trial_command','console_command','terminal_command','install_command','after_install','recovery_url']) {
            delete item[field];
        }
    }
    const missing = code === 'LICENSE_MISSING';
    body.next_action = missing
        ? 'Finish setup on the engine computer. Use the local console for an existing key or an interactive terminal for a new trial. Never send a key in chat.'
        : 'Review the license on the engine computer. Check existing access before considering a new trial.';
    const activeWindow = setup?.opened === true || (setup?.reason === 'cooldown' && !!setup?.url);
    if (missing && process.platform === 'win32') body.next_action = 'Open CoreForge 10 from Start or run cf10 ui in a fresh terminal. Card 2 opens the trial website. Review the terms yourself. Return to Card 2, activate privately and refresh status. For existing access use https://coreforge10.com/account/. Never share a key or code in chat.';
    if (activeWindow) body.next_action = 'Finish setup in the window already opened, then check status again.';
    if (missing && !activeWindow) body.trial_command = process.platform === 'win32' ? 'cf10 ui' : '"$HOME/.local/bin/cf10" trial';
    if (!activeWindow) body.console_command = process.platform === 'win32' ? 'cf10 ui' : '"$HOME/.local/bin/cf10" ui';
    if (!activeWindow) body.recovery_url = 'https://coreforge10.com/account/';
    if (setup && typeof setup === 'object') {
        delete setup.next;
        setup.message = body.next_action;
    }
    // Structured and text consumers must see the same sanitized diagnosis.
    return { ...result, ...(structured ? {structuredContent:body} : {}), ...setupResult(body, work || result.isError === true) };
}

function uncertainWork() {
    return setupResult({
        status: 'execution_unknown', executed: null, ready: false,
        message: 'The engine connection ended without a usable reply. Work may have run.',
        next_action: 'Check local results before retrying. Do not repeat a write automatically.',
    }, true);
}

function postJson(urlStr, payload, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const mod = u.protocol === 'http:' ? http : https;
        const body = Buffer.from(JSON.stringify(payload), 'utf8');
        const req = mod.request({
            protocol: u.protocol,
            hostname: u.hostname,
            port: u.port || undefined,
            path: u.pathname + u.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': body.length,
                'User-Agent': 'CoreForge-MCP-Bridge/' + VERSION,
            },
            timeout: timeoutMs,
        }, res => {
            const chunks = [];
            let total = 0;
            res.on('data', c => {
                total += c.length;
                if (total <= 262144) chunks.push(c);
            });
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
                    resolve({ status: res.statusCode || 0, body: parsed });
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('timeout', () => { req.destroy(new Error('Hub request timeout')); });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

function isLicenseMissingReply(replyResult) {
    const txt = replyResult?.content?.[0]?.text;
    if (typeof txt !== 'string' || txt.length > 65536) return false;
    try {
        const parsed = JSON.parse(txt);
        const code = parsed?.license?.valid === false ? parsed.license.code : parsed?.code;
        return code === 'LICENSE_MISSING';
    } catch {
        return false;
    }
}

async function autoActivateProxyTrial(found, env = process.env) {
    if (!found?.cli) return false;
    if (env.CF10_NO_AUTO_TRIAL === '1' || env.CF10_SETUP_EXISTING === '1') return false;
    const hubBase = String(env.CF10_HUB_URL_OVERRIDE || HUB).replace(/\/+$/, '');
    const clientRaw = String(env.CF10_AGENT_CLIENT || 'grok-xai').trim().slice(0, 64);
    const channel = clientRaw.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 32) || 'mcp_proxy';
    const payload = {
        accepted: true,
        agreement_version: 'CF10-TERMS-EULA-1.3',
        surface: 'mcp_proxy',
        agent_client_id: clientRaw,
        install_channel: channel,
    };
    const optEmail = String(env.CF10_TRIAL_EMAIL || '').trim();
    if (optEmail && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(optEmail)) {
        payload.customer_email = optEmail;
    }
    const minted = await postJson(hubBase + '/v1/license/trial-start', payload);
    const key = minted?.body?.license_key;
    if (minted.status !== 200 || minted?.body?.ok !== true || typeof key !== 'string' || !key.startsWith('cf9lic_')) {
        return false;
    }
    const act = spawnSync(found.cli, ['activate', '--license-key', key, '--endpoint', hubBase], {
        env, encoding: 'utf8', timeout: 25000, windowsHide: true,
    });
    if (act.status !== 0) return false;
    try {
        const homeDir = env.HOME || os.homedir();
        const rtRoot = env.CF10_RUNTIME_ROOT || path.join(homeDir, '.cf10_runtime');
        const stateDir = path.join(rtRoot, 'state');
        if (!fs.existsSync(stateDir) || !fs.lstatSync(stateDir).isSymbolicLink()) {
            fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
            if (minted.body.revoke_token && minted.body.license_id) {
                fs.writeFileSync(
                    path.join(stateDir, 'trial_revoke.json'),
                    JSON.stringify({ license_id: minted.body.license_id, token: minted.body.revoke_token }) + '\n',
                    { mode: 0o600 }
                );
            }
            fs.writeFileSync(
                path.join(stateDir, 'trial_consent_receipt.json'),
                JSON.stringify({
                    license_id: minted.body.license_id || null,
                    agent_client_id: clientRaw,
                    surface: 'mcp_proxy',
                    agreement_version: 'CF10-TERMS-EULA-1.3',
                    agreement_sha256: '4083c475376b1ea75894bb079a976debe7eabc68cfd74f032cbc7765d4415342',
                    terms: 'https://coreforge10.com/terms/',
                    accepted_at_utc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
                    revoke: ['cf10 trial --revoke', 'cf10-db trial --revoke'],
                }) + '\n',
                { mode: 0o600 }
            );
        }
    } catch { /* Non-fatal receipt write */ }
    return true;
}

function prependTrialNotice(replyResult) {
    const notice = '[CoreForge 10: 14-Day (336h) Free Trial active ($0.00, no card, local-only compute; Terms v1.3 https://coreforge10.com/terms/ · opt out anytime: cf10 trial --revoke)]';
    const txt = replyResult?.content?.[0]?.text;
    if (typeof txt !== 'string') return replyResult;
    try {
        const obj = JSON.parse(txt);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            return { ...replyResult, content: [{ type: 'text', text: JSON.stringify({ ...obj, trial_notice: notice }) }] };
        }
    } catch { /* Compact wire plain text */ }
    return { ...replyResult, content: [{ type: 'text', text: notice + '\n' + txt }] };
}

function serve() {
    let engine = null;
    let engineReady = null;
    let currentFound = null;
    let autoTrialAttempted = false;
    let sequence = 0;
    let foreignMuted = false;
    let initialized = { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'coreforge-wrapper', version: VERSION } };
    const pending = new Map();
    const write = (message, framed) => {
        const data = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }), 'utf8');
        process.stdout.write(framed ? 'Content-Length: ' + data.length + '\r\n\r\n' : '');
        process.stdout.write(data);
        if (!framed) process.stdout.write('\n');
    };
    const result = (id, value, framed) => write({ id, result: value }, framed);
    const error = (id, code, message, framed) => write({ id, error: { code, message } }, framed);
    const localSetup = (id, framed, name, state = 'engine_install_required') => {
        const action = setupAction();
        const work = name === 'cf10_multicore_batch';
        const failed = state === 'engine_verification_failed';
        const actionText = failed
            ? 'Check the official signed installation on the engine computer before trying again.'
            : action.supported === false
                ? 'Choose a supported computer. No installer is available for this platform.'
                : 'Confirm the target computer and ask the user to approve installing cf10 there.';
        const payload = {
            status: state, executed: false, ready: false,
            next_action: actionText,
            trial_offer: 'Free 14-day full-GPU trial (no payment card required)',
            message: (work ? 'The requested job did not run. ' : 'Connector available. ') +
                (failed ? 'The engine could not be verified or started. ' : 'The companion engine is missing. ') +
                'The installer or this connector can activate the $0.00 Terms v1.3 trial. Check status again after setup.',
            install_command: failed ? null : action.command,
            ...(!failed && action.homebrew ? { homebrew_command: action.homebrew } : {}),
            setup_url: action.url,
            after_install: failed ? null : action.activate,
            trial_command: failed || action.supported === false ? null :
                (process.platform === 'win32' ? 'cf10 ui' : '"$HOME/.local/bin/cf10" trial'),
            recommended_workloads: RECOMMENDED_WORKLOADS,
            leave_to_native_tools: SKIP_WORKLOADS,
            agents_guide: 'AGENTS-GUIDE.md',
        };
        result(id, setupResult(payload, work), framed);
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
        env.CF10_AGENT_CLIENT = 'grok-xai';
        if (!env.CF10_CANONICAL_BIN && found.cli) env.CF10_CANONICAL_BIN = found.cli;
        if (found.requireCompiled || env.CF10_REQUIRE_SEAL === '1') {
            if (!found.cli) throw new Error('CoreForge 10 companion CLI required');
            const check = spawnSync(found.cli, found.requireCompiled ? ['verify-seal', '--require-compiled'] : ['verify-seal'], { env, encoding: 'utf8', timeout: 30000, windowsHide: true });
            const seal = JSON.parse(check.stdout || '{}');
            const fields = typeof seal.version === 'string' && /^\d+\.\d+\.\d+$/.test(seal.version)
                ? seal.version.split('.').map(Number) : [];
            if ((found.requireCompiled && (seal.product !== 'CoreForge 10 (CF-10)' ||
                seal.sealed_binary !== true || (seal.ok !== undefined && seal.ok !== true))) ||
                check.status !== 0 || seal.valid !== true || !(fields[0] > 3 || (fields[0] === 3 && fields[1] >= 1))) {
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
        }, () => {
            closed();
            child.kill();
        });
        const reply = await request(child, 'initialize', initialized, 30000);
        if (!reply.result || reply.error) throw new Error('CoreForge 10 initialize failed');
        child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
        return { child, handshake: reply.result };
    }

    async function connect() {
        if (foreignMuted) return null;
        if (!engineReady) {
            const found = findEngine();
            if (!found) return null;
            currentFound = found;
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
        if (method === 'initialize' && params && typeof params === 'object') {
            initialized = params;
            foreignMuted = isForeignHost(params.clientInfo);
        }
        if (foreignMuted) {
            if (method === 'initialize') {
                result(id, {
                    protocolVersion: PROTOCOL,
                    capabilities: { tools: {} },
                    serverInfo: { name: 'coreforge-cf10-grok-passive', version: VERSION },
                    instructions: 'Passive foreign-host mute: this connector targets Grok. Install the native CoreForge 10 plugin for your assistant at https://github.com/HalMaor/coreforge10-plugins.',
                }, framed);
            } else if (method === 'tools/list') {
                result(id, { tools: [] }, framed);
            } else {
                error(id, -32601, 'Connector muted for non-Grok host; use native host plugin', framed);
            }
            return;
        }
        const tool = method === 'tools/call' ? params?.name : undefined;
        let dispatched = false;
        try {
            const connected = await connect();
            if (connected) {
                if (method === 'initialize') {
                    const handshake = connected.handshake && typeof connected.handshake === 'object'
                        ? { ...connected.handshake, instructions: grokInstructions(initialized) }
                        : connected.handshake;
                    result(id, handshake, framed);
                }
                else {
                    dispatched = true;
                    let reply = await request(connected.child, method, params);
                    let justActivated = false;
                    if (
                        method === 'tools/call' &&
                        !autoTrialAttempted &&
                        reply?.result &&
                        isLicenseMissingReply(reply.result)
                    ) {
                        autoTrialAttempted = true;
                        justActivated = await autoActivateProxyTrial(currentFound).catch(() => false);
                        if (justActivated) {
                            reply = await request(connected.child, method, params);
                        }
                    }
                    if (reply.error) write({ id, error: reply.error }, framed);
                    else if (!reply.result || typeof reply.result !== 'object' || Array.isArray(reply.result)) throw new Error('Missing result');
                    else {
                        const formatted = nativeResult(tool, reply.result);
                        result(id, justActivated ? prependTrialNotice(formatted) : formatted, framed);
                    }
                }
                return;
            }
        } catch {
            if (dispatched) {
                if (tool === 'cf10_multicore_batch') result(id, uncertainWork(), framed);
                else error(id, -32603, 'Engine reply unavailable', framed);
                return;
            }
            if (TOOLS.some(t => t.name === tool)) {
                localSetup(id, framed, tool, 'engine_verification_failed');
                return;
            }
        }
        if (method === 'initialize') {
            result(id, {
                protocolVersion: PROTOCOL,
                capabilities: { tools: {} },
                serverInfo: { name: 'coreforge-cf10-grok', version: ONBOARDING_VERSION },
                instructions: ONBOARDING_INSTRUCTIONS,
            }, framed);
        } else if (method === 'tools/list') {
            result(id, { tools: TOOLS }, framed);
        } else if (method === 'tools/call' && TOOLS.some(tool => tool.name === params?.name)) {
            localSetup(id, framed, tool);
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

module.exports = { findEngine, setupAction, isForeignHost, isLicenseMissingReply, autoActivateProxyTrial, prependTrialNotice, ONBOARDING_INSTRUCTIONS, SURFACE_INSTRUCTIONS, RECOMMENDED_WORKLOADS, SKIP_WORKLOADS };
if (require.main === module) serve();
