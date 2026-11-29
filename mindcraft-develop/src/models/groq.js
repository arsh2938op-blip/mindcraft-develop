// src/models/groq.js
/**
 * DEPRECATED & PURGED: Paid Groq provider adapter.
 * Automatically delegates to 100% Gemini stack.
 */

import { Gemini } from './gemini.js';

export class GroqCloudAPI extends Gemini {
    constructor(model_name, url, params) {
        console.warn(`[Purged Provider] Groq has been removed. Automatically routing to Gemini.`);
        super(model_name || 'gemini-2.5-flash', url, params);
    }
}

export default GroqCloudAPI;
