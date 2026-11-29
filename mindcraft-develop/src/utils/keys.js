import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const managers = {};

function init(name) {
    if (managers[name]) return;

    let data = {};
    const possiblePaths = [
        "./keys.json",
        "./mindcraft-develop/keys.json",
        path.join(__dirname, "../../keys.json"),
        path.join(process.cwd(), "keys.json"),
        path.join(process.cwd(), "mindcraft-develop", "keys.json")
    ];

    for (const p of possiblePaths) {
        try {
            if (fs.existsSync(p)) {
                data = JSON.parse(fs.readFileSync(p, "utf8"));
                if (data[name]) break;
            }
        } catch {
            // continue checking
        }
    }

    let raw = data[name] || process.env[name];

    // For legacy paid keys that have been purged, provide a safe fallback instead of throwing
    if (!raw) {
        const legacyKeys = [
            'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GROQCLOUD_API_KEY',
            'REPLICATE_API_KEY', 'HUGGINGFACE_API_KEY', 'QWEN_API_KEY',
            'XAI_API_KEY', 'MISTRAL_API_KEY', 'DEEPSEEK_API_KEY'
        ];
        if (legacyKeys.includes(name)) {
            console.warn(`[keys.js] Note: "${name}" is a purged paid provider. 100% Gemini stack active.`);
            managers[name] = { keys: ['purged_key'], index: 0 };
            return;
        }
        throw new Error(`Missing API key: ${name}. Please set ${name} in keys.json`);
    }

    let keys;
    if (Array.isArray(raw)) {
        keys = raw;
    } else {
        keys = [raw];
    }

    keys = keys
        .map(k => String(k).trim())
        .filter(Boolean);

    if (keys.length === 0) {
        throw new Error(`No API keys found for ${name}`);
    }

    managers[name] = {
        keys,
        index: 0
    };
}

export function getKey(name) {
    init(name);
    return managers[name].keys[managers[name].index];
}

export function rotateKey(name) {
    init(name);
    const manager = managers[name];

    if (manager.keys.length <= 1) {
        console.warn(`[${name}] Only one API key configured.`);
        return false;
    }

    if (manager.index >= manager.keys.length - 1) {
        console.error(`[${name}] All API keys exhausted.`);
        return false;
    }

    manager.index++;
    console.log(`[${name}] Switched to key ${manager.index + 1}/${manager.keys.length}`);
    return true;
}

export function resetKeys(name) {
    init(name);
    managers[name].index = 0;
}

export function currentKey(name) {
    init(name);
    return {
        index: managers[name].index,
        total: managers[name].keys.length
    };
}

export function hasKey(name) {
    try {
        return !!getKey(name);
    } catch {
        return false;
    }
}
