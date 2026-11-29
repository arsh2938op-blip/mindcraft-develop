import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { Gemini } from './gemini.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Whitelist of active model providers: 100% Gemini & local FlameAGI/Ollama stack
const ALLOWED_PROVIDERS = new Set(['google', 'FlameAGI', 'ollama']);

// Dynamically discover supported model classes in this directory
const apiMap = await (async () => {
    const map = {
        'google': Gemini
    };

    const files = (await fs.readdir(__dirname))
        .filter(f => f.endsWith('.js') && f !== '_model_map.js' && f !== 'prompter.js' && f !== 'gpt.js' && f !== 'groq.js');

    for (const file of files) {
        try {
            const moduleUrl = pathToFileURL(path.join(__dirname, file)).href;
            const mod = await import(moduleUrl);
            for (const exported of Object.values(mod)) {
                if (typeof exported === 'function' && Object.prototype.hasOwnProperty.call(exported, 'prefix')) {
                    const prefix = exported.prefix;
                    if (typeof prefix === 'string' && ALLOWED_PROVIDERS.has(prefix)) {
                        map[prefix] = exported;
                    }
                }
            }
        } catch (e) {
            console.warn('[ModelMap] Failed to load model module:', file, e?.message || e);
        }
    }
    return map;
})();

/**
 * Standardize model routing exclusively to Gemini (or local Ollama/FlameAGI).
 * Automatically redirects all legacy paid third-party models (Claude, GPT, DeepSeek, Groq, etc.) to Gemini.
 */
export function selectAPI(profile) {
    if (typeof profile === 'string' || profile instanceof String) {
        profile = { model: profile };
    }

    if (!profile) {
        profile = { model: 'gemini-2.5-flash', api: 'google' };
    }

    // Local / Ollama backwards compatibility
    if (profile.api?.includes('local') || profile.model?.includes('local')) {
        profile.api = 'ollama';
        if (profile.model) {
            profile.model = profile.model.replace('local', 'ollama');
        }
        return profile;
    }

    if (profile.model?.startsWith('FlameAGI') || profile.api === 'FlameAGI') {
        profile.api = 'FlameAGI';
        return profile;
    }

    if (profile.model?.startsWith('ollama') || profile.api === 'ollama') {
        profile.api = 'ollama';
        return profile;
    }

    const rawModel = (profile.model || '').toLowerCase();
    const rawApi = (profile.api || '').toLowerCase();

    // Check for paid third-party providers to purge & redirect to Gemini
    const isPaidProvider = 
        rawApi.includes('openai') || rawApi.includes('gpt') ||
        rawApi.includes('anthropic') || rawApi.includes('claude') ||
        rawApi.includes('groq') || rawApi.includes('deepseek') ||
        rawApi.includes('mistral') || rawApi.includes('xai') ||
        rawApi.includes('qwen') || rawApi.includes('azure') ||
        rawApi.includes('mercury') || rawApi.includes('cerebras') ||
        rawModel.includes('gpt') || rawModel.includes('o1') || rawModel.includes('o3') ||
        rawModel.includes('claude') || rawModel.includes('deepseek') ||
        rawModel.includes('groq') || rawModel.includes('mistral') ||
        rawModel.includes('grok') || rawModel.includes('qwen');

    if (isPaidProvider) {
        console.log(`[ModelMap] Redirecting legacy paid model "${profile.model || profile.api}" -> Gemini.`);
        profile.api = 'google';
        return profile;
    }

    // Default to Google Gemini for everything else
    profile.api = 'google';
    if (!profile.model || profile.model === 'default') {
        profile.model = 'gemini-2.5-flash';
    }

    let model_name = profile.model.replace(profile.api + '/', ''); // remove prefix if present
    profile.model = model_name === '' ? 'gemini-2.5-flash' : model_name;
    return profile;
}

export function createModel(profile) {
    if (!profile) {
        return new Gemini('gemini-2.5-flash');
    }

    if (typeof profile === 'string') {
        profile = selectAPI(profile);
    }

    if (!profile.api || !apiMap[profile.api]) {
        // Fallback to Gemini
        return new Gemini(profile.model || 'gemini-2.5-flash', profile.url, profile.params);
    }

    const ModelClass = apiMap[profile.api] || Gemini;
    return new ModelClass(profile.model, profile.url, profile.params);
}
