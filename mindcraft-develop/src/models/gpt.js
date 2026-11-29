// src/models/gpt.js
/**
 * DEPRECATED & PURGED: Paid OpenAI / GPT provider adapter.
 * Automatically delegates to 100% Gemini stack.
 */

import { Gemini } from './gemini.js';

export class GPT extends Gemini {
    constructor(model_name, url, params) {
        console.warn(`[Purged Provider] GPT/OpenAI has been removed. Automatically routing to Gemini.`);
        super(model_name || 'gemini-2.5-flash', url, params);
    }
}

export const TTSConfig = {
    sendAudioRequest: async () => {
        console.warn('[Purged Provider] OpenAI TTS has been purged. Audio routed to local Web Speech API.');
        return null;
    },
    baseUrl: ''
};

export default GPT;
