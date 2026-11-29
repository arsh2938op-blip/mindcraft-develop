import fs from 'fs';
import path from 'path';
import { AgentProcess } from '../process/agent_process.js';
import { getServer } from './mcserver.js';

let connected = false;
let agent_processes = {};
let agent_count = 0;

export async function init(host_public = false, port = 8080, auto_open_ui = false) {
    if (connected) {
        console.warn('Mindcraft already initialized.');
        return;
    }
    connected = true;
    console.log('[Mindcraft] Initialized in headless zero-server mode (Optimized for 8GB RAM).');
}

export async function createAgent(settings) {
    if (!settings.profile || !settings.profile.name) {
        console.error('Agent name is required in profile');
        return {
            success: false,
            error: 'Agent name is required in profile'
        };
    }
    settings = JSON.parse(JSON.stringify(settings));
    let agent_name = settings.profile.name;
    const agentIndex = agent_count++;
    let load_memory = settings.load_memory || false;
    let init_message = settings.init_message || null;

    // Persist settings for the agent process to read directly without any web server
    try {
        const botDir = path.resolve('.bots', agent_name);
        if (!fs.existsSync(botDir)) {
            fs.mkdirSync(botDir, { recursive: true });
        }
        fs.writeFileSync(path.join(botDir, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8');
    } catch (e) {
        console.warn(`Could not save settings for ${agent_name}:`, e.message);
    }

    try {
        try {
            const server = await getServer(settings.host, settings.port, settings.minecraft_version);
            settings.host = server.host;
            settings.port = server.port;
            settings.minecraft_version = server.version;
        } catch (error) {
            console.warn(`Error getting server:`, error);
            if (settings.minecraft_version === "auto") {
                settings.minecraft_version = null;
            }
            console.warn(`Attempting to connect anyway...`);
        }

        const agentProcess = new AgentProcess(agent_name);
        agentProcess.start(load_memory, init_message, agentIndex);
        agent_processes[settings.profile.name] = agentProcess;
    } catch (error) {
        console.error(`Error creating agent ${agent_name}:`, error);
        destroyAgent(agent_name);
        return {
            success: false,
            error: error.message
        };
    }
    return {
        success: true,
        error: null
    };
}

export function getAgentProcess(agentName) {
    return agent_processes[agentName];
}

export function startAgent(agentName) {
    if (agent_processes[agentName]) {
        agent_processes[agentName].forceRestart();
    } else {
        console.error(`Cannot start agent ${agentName}; not found`);
    }
}

export function stopAgent(agentName) {
    if (agent_processes[agentName]) {
        agent_processes[agentName].stop();
    }
}

export function destroyAgent(agentName) {
    if (agent_processes[agentName]) {
        agent_processes[agentName].stop();
        delete agent_processes[agentName];
    }
}

export function shutdown() {
    console.log('[Mindcraft] Shutting down headless agents');
    for (let agentName in agent_processes) {
        agent_processes[agentName].stop();
    }
    setTimeout(() => {
        process.exit(0);
    }, 1000);
}
