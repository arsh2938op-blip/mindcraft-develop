// src/utils/localEmbeddings.js
/**
 * Lightweight, zero-dependency local embedding engine running 100% inside Node.js / browser.
 * Replaces external paid cloud embedding APIs with fast, deterministic, zero-cost semantic feature vectors.
 */

const VECTOR_DIM = 256;

// FNV-1a 32-bit hash function
function fnv1a(str, seed = 0x811c9dc5) {
    let hval = seed;
    for (let i = 0; i < str.length; i++) {
        hval ^= str.charCodeAt(i);
        hval += (hval << 1) + (hval << 4) + (hval << 7) + (hval << 8) + (hval << 24);
    }
    return hval >>> 0;
}

// Generate token n-grams and subword features
function extractFeatures(text) {
    if (!text || typeof text !== 'string') return [];
    
    // Normalize text
    const clean = text
        .toLowerCase()
        .replace(/([a-z])([A-Z])/g, '$1 $2') // camelCase split
        .replace(/[^a-z0-9_\s]/g, ' ')
        .trim();

    const words = clean.split(/\s+/).filter(Boolean);
    const features = [];

    for (let i = 0; i < words.length; i++) {
        const word = words[i];
        // Whole word feature
        features.push({ token: `w:${word}`, weight: 1.0 });

        // Bigrams of words
        if (i < words.length - 1) {
            features.push({ token: `bi:${word}_${words[i + 1]}`, weight: 1.5 });
        }

        // Subword char n-grams (length 3 to 5) for morphology & typo tolerance
        const wrapped = `^${word}$`;
        for (let n = 3; n <= 5 && n <= wrapped.length; n++) {
            for (let j = 0; j <= wrapped.length - n; j++) {
                const sub = wrapped.substring(j, j + n);
                features.push({ token: `sub:${sub}`, weight: 0.6 });
            }
        }
    }

    return features;
}

export function computeLocalEmbedding(text, dim = VECTOR_DIM) {
    const vector = new Float32Array(dim);
    const features = extractFeatures(text);

    if (features.length === 0) {
        return Array.from(vector);
    }

    for (const { token, weight } of features) {
        const h1 = fnv1a(token, 0x811c9dc5);
        const h2 = fnv1a(token, 0x9e3779b9);

        const index = h1 % dim;
        // Sign hash for random projection (+1 or -1)
        const sign = (h2 & 1) === 0 ? 1 : -1;

        vector[index] += sign * weight;
    }

    // L2 Normalize
    let norm = 0;
    for (let i = 0; i < dim; i++) {
        norm += vector[i] * vector[i];
    }
    norm = Math.sqrt(norm);

    if (norm > 0) {
        for (let i = 0; i < dim; i++) {
            vector[i] /= norm;
        }
    }

    return Array.from(vector);
}

export class LocalEmbedder {
    constructor(dim = VECTOR_DIM) {
        this.dim = dim;
    }

    async embed(text) {
        if (Array.isArray(text)) {
            return text.map(t => computeLocalEmbedding(t, this.dim));
        }
        return computeLocalEmbedding(text, this.dim);
    }
}

export const localEmbedder = new LocalEmbedder();
export default localEmbedder;

