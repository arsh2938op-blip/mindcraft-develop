import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import convoManager from './conversation.js';
import settings, { setSettings } from './settings.js';
import { getFullState } from './library/full_state.js';

// Headless in-memory proxy for agent communication
// Zero web server, zero socket.io network overhead, optimized for 8GB RAM

class MindServerProxy {
    constructor() {
        if (MindServerProxy.instance) {
            return MindServerProxy.instance;
        }
        
        this.socket = new EventEmitter();
        this.connected = false;
        this.agents = [];
        this.name = null;
        this.agent = null;
        MindServerProxy.instance = this;
    }

    async connect(name, port = 8080) {
        this.name = name;
        this.connected = true;

        // Load settings directly from disk without HTTP/socket server
        let loadedSettings = null;
        const candidatePaths = [
            path.resolve('.bots', name, 'settings.json'),
            path.resolve('bots', name, 'settings.json'),
            path.resolve('generated', `${name}_settings.json`)
        ];

        for (const p of candidatePaths) {
            try {
                if (fs.existsSync(p)) {
                    loadedSettings = JSON.parse(fs.readFileSync(p, 'utf8'));
                    break;
                }
            } catch (err) {
                console.warn(`[Proxy] Failed to read ${p}:`, err.message);
            }
        }

        if (loadedSettings) {
            setSettings(loadedSettings);
        } else if (settings && settings.profile) {
            console.log(`[Proxy] Using existing memory settings for ${name}`);
        } else {
            // Check default profiles
            const profileCandidate = path.resolve('profiles', `${name}.json`);
            if (fs.existsSync(profileCandidate)) {
                try {
                    const prof = JSON.parse(fs.readFileSync(profileCandidate, 'utf8'));
                    setSettings({ profile: prof });
                } catch {
                    // ignore
                }
            }
        }

        // Setup local event handlers on our in-memory EventEmitter
        this.socket.on('chat-message', (agentName, json) => {
            convoManager.receiveFromBot(agentName, json);
        });

        this.socket.on('agents-status', (agents) => {
            this.agents = agents;
            convoManager.updateAgents(agents);
            if (this.agent?.task) {
                this.agent.task.updateAvailableAgents(agents);
            }
        });

        this.socket.on('restart-agent', (agentName) => {
            console.log(`[Proxy] Restarting agent: ${agentName}`);
            this.agent?.cleanKill();
        });

        this.socket.on('send-message', (data) => {
            try {
                this.agent?.respondFunc(data.from, data.message);
            } catch (error) {
                console.error('[Proxy] Error responding to message: ', error);
            }
        });

        this.socket.on('get-full-state', (callback) => {
            try {
                const state = getFullState(this.agent);
                if (typeof callback === 'function') callback(state);
            } catch (error) {
                console.error('[Proxy] Error getting full state:', error);
                if (typeof callback === 'function') callback(null);
            }
        });

        console.log(`[Proxy] Agent ${name} initialized in headless zero-server mode.`);
        return Promise.resolve();
    }

    setAgent(agent) {
        this.agent = agent;
    }

    getAgents() {
        return this.agents;
    }

    getNumOtherAgents() {
        return Math.max(0, this.agents.length - 1);
    }

    login() {
        console.log(`[Proxy] Agent ${this.agent?.name || this.name} logged into world.`);
    }

    shutdown() {
        console.log(`[Proxy] Agent ${this.agent?.name || this.name} requested shutdown.`);
        this.socket.emit('shutdown');
    }

    getSocket() {
        return this.socket;
    }
}

// Create and export singleton instance
export const serverProxy = new MindServerProxy();

// For chatting with other bots
export function sendBotChatToServer(agentName, json) {
    serverProxy.getSocket().emit('chat-message', agentName, json);
}

// For sending general output
export function sendOutputToServer(agentName, message) {
    serverProxy.getSocket().emit('bot-output', agentName, message);
}
