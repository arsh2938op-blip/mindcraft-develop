import { GoogleGenAI } from '@google/genai';
import { strictFormat } from '../utils/text.js';
import { getKey, rotateKey } from '../utils/keys.js';
import { localEmbedder } from '../utils/localEmbeddings.js';

export class Gemini {
    static prefix = 'google';

    constructor(model_name, url, params) {
        this.raw_model_name = model_name;
        this.params = params || {};
        this.url = url;

        this.safetySettings = [
            {
                category: "HARM_CATEGORY_DANGEROUS",
                threshold: "BLOCK_NONE",
            },
            {
                category: "HARM_CATEGORY_HARASSMENT",
                threshold: "BLOCK_NONE",
            },
            {
                category: "HARM_CATEGORY_HATE_SPEECH",
                threshold: "BLOCK_NONE",
            },
            {
                category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
                threshold: "BLOCK_NONE",
            },
            {
                category: "HARM_CATEGORY_DANGEROUS_CONTENT",
                threshold: "BLOCK_NONE",
            },
        ];

        // Determine tier and model name
        this.model_name = this.resolveModelTier(model_name, this.params);

        this.genAI = new GoogleGenAI({
            apiKey: getKey('GEMINI_API_KEYS')
        });
    }

    /**
     * Resolve model name and tier:
     * - Fast / Real-Time Tier: gemini-2.5-flash / gemini-3.8-flash (low-reasoning, ultra-low latency, cost-efficient for live loops)
     * - Deep Reasoning Tier: gemini-2.5-pro / gemini-3.8-pro (activated when explicit deep multi-step reasoning is requested)
     */
    resolveModelTier(model, params = {}) {
        let clean = model ? String(model).trim() : '';

        // Strip prefix if present
        if (clean.startsWith('google/')) clean = clean.substring(7);
        if (clean.startsWith('gemini/')) clean = clean.substring(7);

        // Check if deep multi-step reasoning is explicitly requested
        const explicitReasoning = 
            params?.reasoning?.effort === 'high' || 
            params?.reasoning === true || 
            params?.thinking === true ||
            clean.includes('reasoning') ||
            clean.includes('thinker') ||
            clean.includes('pro');

        // Legacy / third-party model mapping to Gemini tiers
        const legacyMap = {
            // High reasoning / planning legacy models -> Gemini Pro tier
            'gpt-5.4': 'gemini-2.5-pro',
            'gpt-4': 'gemini-2.5-pro',
            'gpt-4o': 'gemini-2.5-pro',
            'o1': 'gemini-2.5-pro',
            'o3': 'gemini-2.5-pro',
            'claude-sonnet-4-6': 'gemini-2.5-pro',
            'claude-sonnet-4-20250514': 'gemini-2.5-pro',
            'claude-3-5-sonnet-latest': 'gemini-2.5-pro',
            'deepseek-reasoner': 'gemini-2.5-pro',
            'andy-4:micro-q8_0': 'gemini-2.5-pro',
            'sweaterdog/andy-4:micro-q8_0': 'gemini-2.5-pro',

            // Fast / real-time runtime legacy models -> Gemini Flash tier
            'gpt': 'gemini-2.5-flash',
            'claude': 'gemini-2.5-flash',
            'groq': 'gemini-2.5-flash',
            'deepseek': 'gemini-2.5-flash',
            'grok': 'gemini-2.5-flash',
            'mistral': 'gemini-2.5-flash',
            'qwen': 'gemini-2.5-flash',
            'llama': 'gemini-2.5-flash',
            'azure': 'gemini-2.5-flash',
            'gpt-4o-mini': 'gemini-2.5-flash',
            'gpt-5.4-mini': 'gemini-2.5-flash',
            'gpt-oss:20b-cloud': 'gemini-2.5-flash',
            'gpt-oss:20b': 'gemini-2.5-flash',
            'claude-3-haiku': 'gemini-2.5-flash',
            'deepseek-chat': 'gemini-2.5-flash',
            'llama-3.3-70b-versatile': 'gemini-2.5-flash',
            'grok-4-fast-reasoning': 'gemini-2.5-flash',
            'qwen-max': 'gemini-2.5-flash',
            'mistral-large-latest': 'gemini-2.5-flash'
        };

        if (legacyMap[clean]) {
            clean = legacyMap[clean];
        }

        if (!clean || clean === 'default' || clean === 'gemini') {
            return explicitReasoning ? 'gemini-2.5-pro' : 'gemini-2.5-flash';
        }

        // If explicitly requested deep reasoning and model is a flash model, upgrade to pro or keep with thinking
        if (explicitReasoning && !clean.includes('pro')) {
            if (clean.includes('3.8')) return 'gemini-3.8-pro';
            if (clean.includes('2.5')) return 'gemini-2.5-pro';
            return 'gemini-2.5-pro';
        }

        return clean;
    }

    normalizeModel(model) {
        return this.resolveModelTier(model || this.model_name, this.params);
    }

    async sendRequest(turns, systemMessage) {
        const model = this.normalizeModel(this.model_name);
        const isFastTier = model.includes('flash');

        console.log(`[Gemini] Model: ${model} (${isFastTier ? 'Fast Real-Time Tier' : 'Deep Reasoning Tier'})`);

        turns = strictFormat(turns);
        const contents = turns.map(turn => ({
            role: turn.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: turn.content }]
        }));

        // Configuration
        const config = {
            systemInstruction: systemMessage,
            ...(this.params || {})
        };

        // For fast real-time loops, minimize thinking overhead to ensure instant reaction times
        if (isFastTier && !this.params?.reasoning && !this.params?.thinking && !config.thinkingConfig) {
            config.thinkingConfig = { thinkingBudget: 0 };
        }

        let attempts = 0;
        while (true) {
            try {
                const result = await this.genAI.models.generateContent({
                    model: model,
                    contents: contents,
                    safetySettings: this.safetySettings,
                    config: config
                });

                const response = await result.text;
                console.log('[Gemini] Response received.');
                return response;

            } catch (err) {
                const msg = String(err?.message || err).toLowerCase();
                const shouldRotate =
                    msg.includes("429") ||
                    msg.includes("quota") ||
                    msg.includes("resource_exhausted") ||
                    msg.includes("rate limit");

                if (!shouldRotate) {
                    // If thinkingBudget=0 caused error on non-thinking models, retry without it
                    if (config.thinkingConfig) {
                        delete config.thinkingConfig;
                        continue;
                    }
                    throw err;
                }

                console.warn("[Gemini] API key quota exhausted, rotating key...");
                if (!rotateKey("GEMINI_API_KEYS")) {
                    throw new Error("All Gemini API keys exhausted.");
                }

                this.genAI = new GoogleGenAI({
                    apiKey: getKey("GEMINI_API_KEYS")
                });

                attempts++;
                if (attempts >= 20) {
                    throw new Error("Gemini retry limit exceeded.");
                }
            }
        }
    }

    /**
     * Native Gemini multimodal vision request using inline data parts.
     */
    async sendVisionRequest(turns, systemMessage, imageBuffer) {
        const model = this.normalizeModel(this.model_name);
        console.log(`[Gemini Vision] Multimodal request using ${model}`);

        // Detect MIME type
        const isPng = imageBuffer.length > 8 && imageBuffer[0] === 0x89 && imageBuffer[1] === 0x50;
        const mimeType = isPng ? 'image/png' : 'image/jpeg';

        const imagePart = {
            inlineData: {
                data: imageBuffer.toString('base64'),
                mimeType: mimeType
            }
        };

        turns = strictFormat(turns);
        const contents = turns.map(turn => ({
            role: turn.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: turn.content }]
        }));

        contents.push({
            role: 'user',
            parts: [
                { text: systemMessage ? `Analyze this Minecraft screenshot. Instructions: ${systemMessage}` : 'Analyze this Minecraft screenshot in detail.' },
                imagePart
            ]
        });

        let attempts = 0;
        while (true) {
            try {
                const result = await this.genAI.models.generateContent({
                    model: model,
                    contents: contents,
                    safetySettings: this.safetySettings,
                    config: {
                        systemInstruction: systemMessage,
                        ...(this.params || {})
                    }
                });

                const response = await result.text;
                console.log('[Gemini Vision] Multimodal response received.');
                return response;

            } catch (err) {
                const msg = String(err?.message || err).toLowerCase();
                const shouldRotate =
                    msg.includes("429") ||
                    msg.includes("quota") ||
                    msg.includes("resource_exhausted") ||
                    msg.includes("rate limit");

                if (shouldRotate) {
                    console.warn("[Gemini Vision] Quota exhausted, rotating key...");
                    if (rotateKey("GEMINI_API_KEYS")) {
                        this.genAI = new GoogleGenAI({ apiKey: getKey("GEMINI_API_KEYS") });
                        attempts++;
                        if (attempts < 20) continue;
                    }
                }

                console.error('[Gemini Vision] Error:', err.message || err);
                return "Vision analysis unavailable. Use other senses to navigate.";
            }
        }
    }

    /**
     * Local browser/node vector embedding alternative.
     * Zero-cost, zero cloud latency.
     */
    async embed(text) {
        return localEmbedder.embed(text);
    }
}

// Clean fallback audio request (cloud voice removed in favor of local browser-native Web Speech)
const sendAudioRequest = async (text, model, voice, url) => {
    console.log('[Gemini TTS] Audio routed to local Web Speech API.');
    return null;
};

export const TTSConfig = {
    sendAudioRequest
};

export default Gemini;
