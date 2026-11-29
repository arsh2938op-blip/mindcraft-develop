// src/agent/speak.js

import { exec } from 'child_process';

/*
 * ============================================================
 * MINDCRAFT SPEAK SYSTEM
 * ============================================================
 *
 * 100% Free, Zero-Cost Local Speech System.
 * All external paid audio APIs (OpenAI, ElevenLabs, etc.) have been purged.
 *
 * Supported Voice Modes:
 *   - 'system': Built-in OS speech synthesizer (Windows System.Speech, macOS say, Linux espeak)
 *   - 'flame': Flame's local voice (offline, zero-cost)
 *   - 'browser': Native browser Web Speech API (window.speechSynthesis in UI renderer)
 *
 * ============================================================
 */

const speakingQueue = [];
let isSpeaking = false;

/**
 * Speak text.
 * Defaults to local system/flame speech.
 */
export function speak(text, speakModel = 'system') {
    if (typeof text !== 'string' || text.trim() === '') {
        return;
    }

    const item = {
        text: text.trim(),
        model: speakModel,
        ready: Promise.resolve()
    };

    speakingQueue.push(item);

    if (!isSpeaking) {
        processQueue();
    }
}

async function processQueue() {
    if (isSpeaking) {
        return;
    }

    isSpeaking = true;

    while (speakingQueue.length > 0) {
        const item = speakingQueue.shift();
        if (!item || typeof item.text !== 'string' || item.text.trim() === '') {
            continue;
        }

        try {
            await item.ready;
            // Play using local system synthesizer
            await playSystemTTS(item.text);
        } catch (error) {
            console.error('[TTS] Error:', error?.message || error);
        }
    }

    isSpeaking = false;
}

/**
 * Local OS built-in speech engine:
 * Windows: System.Speech.Synthesis
 * macOS: say
 * Linux: espeak
 * 
 * 100% offline, zero-cost, no cloud APIs.
 */
function playSystemTTS(text) {
    return new Promise(resolve => {
        const isWindows = process.platform === 'win32';
        const isMac = process.platform === 'darwin';
        let command;

        if (isWindows) {
            const safeText = text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
            command =
                `powershell -NoProfile -Command "` +
                `Add-Type -AssemblyName System.Speech; ` +
                `$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; ` +
                `$s.Rate=1; ` +
                `$s.Speak('${safeText}'); ` +
                `$s.Dispose()"`;
        } else if (isMac) {
            const safeText = text.replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
            command = `say "${safeText}"`;
        } else {
            const safeText = text.replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
            command = `espeak "${safeText}"`;
        }

        exec(command, error => {
            if (error) {
                console.error('[TTS] System voice error:', error.message);
            }
            resolve();
        });
    });
}

/**
 * Flame-specific helper
 */
export function speakFlame(text) {
    return speak(text, 'flame');
}

export function isSpeakBusy() {
    return isSpeaking;
}

export function getSpeakQueueLength() {
    return speakingQueue.length;
}

export function clearSpeakQueue() {
    speakingQueue.length = 0;
}
