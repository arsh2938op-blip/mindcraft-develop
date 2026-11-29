// src/agent/flameagi/memory/bridge.js
//
// Shared Memory Bridge between Mindcraft Bot and FlameAGI (Desktop & WhatsApp)
// Unifies .flame/state/ and Mindcraft bot profile memory (.bots/FLAMEAGI_1/memory.json)
// Logs real-time actions, inventory status, and defense data for leader Emperorop7528

import fs from 'fs';
import path from 'path';
import os from 'os';

export const LEADER_NAME = 'Emperorop7528';

// Target state paths
const WINPILOT_STATE_DIR = 'C:\\Users\\Dell\\Downloads\\winpilot-fixed\\winpilot\\.flame\\state';
const LOCAL_STATE_DIR = path.resolve('.flame', 'state');
const HOME_FLAME_DIR = path.join(os.homedir(), '.flameagi');

class SharedMemoryBridge {
    constructor() {
        this.threatsEliminatedCount = 0;
        this.lastDefenseEvent = null;
        this.recentActions = [];
        this.lastSyncTime = 0;
    }

    _ensureDir(dirPath) {
        try {
            if (!fs.existsSync(dirPath)) {
                fs.mkdirSync(dirPath, { recursive: true });
            }
        } catch (e) {
            // ignore
        }
    }

    _getInventorySummary(bot) {
        if (!bot || !bot.inventory) {
            return {
                heldItem: null,
                armor: {},
                weapons: [],
                food: [],
                resources: {},
                totalSlotsUsed: 0
            };
        }

        const items = bot.inventory.items();
        const weapons = [];
        const food = [];
        const resources = {};
        let heldItem = bot.heldItem?.name || null;

        for (const item of items) {
            const name = item.name.toLowerCase();
            if (name.includes('sword') || name.includes('axe') || name.includes('bow') || name.includes('crossbow') || name.includes('trident')) {
                weapons.push(`${item.count}x ${item.name}`);
            } else if (name.includes('apple') || name.includes('bread') || name.includes('beef') || name.includes('pork') || name.includes('chicken') || name.includes('mutton') || name.includes('carrot') || name.includes('potato') || name.includes('cooked')) {
                food.push(`${item.count}x ${item.name}`);
            } else if (name.includes('iron') || name.includes('diamond') || name.includes('gold') || name.includes('coal') || name.includes('wood') || name.includes('log') || name.includes('stone') || name.includes('cobblestone')) {
                resources[item.name] = (resources[item.name] || 0) + item.count;
            }
        }

        const armor = {
            head: bot.inventory.slots[5]?.name || null,
            torso: bot.inventory.slots[6]?.name || null,
            legs: bot.inventory.slots[7]?.name || null,
            feet: bot.inventory.slots[8]?.name || null
        };

        return {
            heldItem,
            armor,
            weapons: weapons.slice(0, 5),
            food: food.slice(0, 5),
            resources,
            totalSlotsUsed: items.length
        };
    }

    _getLeaderDefenseData(bot) {
        if (!bot) {
            return {
                targetLeader: LEADER_NAME,
                leaderFound: false,
                leaderDistance: null,
                leaderPosition: null,
                leaderHealth: null,
                defenseMode: 'patrol',
                defenseSummary: `Leader ${LEADER_NAME} is not currently detected in sensory range.`,
                threatsEliminated: this.threatsEliminatedCount,
                threatsNearby: [],
                lastDefenseEvent: this.lastDefenseEvent
            };
        }

        const leaderPlayer = bot.players ? bot.players[LEADER_NAME] : null;
        const leaderEntity = leaderPlayer?.entity;

        // Detect nearby hostile mobs
        const nearbyHostiles = [];
        if (bot.entities) {
            for (const id in bot.entities) {
                const entity = bot.entities[id];
                if (!entity || !entity.position) continue;
                const type = entity.name?.toLowerCase() || '';
                const isHostile = type.includes('zombie') || type.includes('skeleton') || type.includes('creeper') || 
                                  type.includes('spider') || type.includes('enderman') || type.includes('witch') || 
                                  type.includes('pillager') || type.includes('phantom');
                if (isHostile) {
                    const dist = bot.entity ? Math.round(bot.entity.position.distanceTo(entity.position)) : 999;
                    if (dist <= 16) {
                        nearbyHostiles.push(`${entity.name} (${dist}m)`);
                    }
                }
            }
        }

        if (leaderEntity && leaderEntity.position && bot.entity) {
            const distance = Math.round(bot.entity.position.distanceTo(leaderEntity.position));
            const isGuarding = distance <= 10;
            const statusSummary = nearbyHostiles.length > 0
                ? `Defending leader ${LEADER_NAME} against ${nearbyHostiles.length} threat(s)! [${nearbyHostiles.join(', ')}]`
                : `Actively escorting & guarding leader ${LEADER_NAME} (${distance}m away). Perimeter is secure.`;

            return {
                targetLeader: LEADER_NAME,
                leaderFound: true,
                leaderDistance: distance,
                leaderPosition: {
                    x: Math.round(leaderEntity.position.x),
                    y: Math.round(leaderEntity.position.y),
                    z: Math.round(leaderEntity.position.z)
                },
                leaderHealth: leaderEntity.health ?? null,
                defenseMode: isGuarding ? 'active_guard' : 'escort',
                defenseSummary: statusSummary,
                threatsEliminated: this.threatsEliminatedCount,
                threatsNearby: nearbyHostiles,
                lastDefenseEvent: this.lastDefenseEvent
            };
        }

        return {
            targetLeader: LEADER_NAME,
            leaderFound: !!leaderPlayer,
            leaderDistance: null,
            leaderPosition: null,
            leaderHealth: null,
            defenseMode: 'patrol',
            defenseSummary: leaderPlayer 
                ? `Leader ${LEADER_NAME} is online in world. Scanning for position...`
                : `Standing guard on perimeter. Leader ${LEADER_NAME} not in server.`,
            threatsEliminated: this.threatsEliminatedCount,
            threatsNearby: nearbyHostiles,
            lastDefenseEvent: this.lastDefenseEvent
        };
    }

    recordThreatEliminated(agent, threatName) {
        this.threatsEliminatedCount++;
        this.lastDefenseEvent = `Eliminated ${threatName} defending ${LEADER_NAME} at ${new Date().toLocaleTimeString()}`;
        console.log(`[DefenseBridge] ${this.lastDefenseEvent}`);
        this.syncBotState(agent, { currentAction: `Eliminated threat ${threatName}` });
    }

    recordAction(agent, actionName, details = '') {
        const entry = `${actionName}${details ? `: ${details}` : ''} [${new Date().toLocaleTimeString()}]`;
        this.recentActions.unshift(entry);
        if (this.recentActions.length > 15) this.recentActions.pop();
        this.syncBotState(agent, { currentAction: actionName });
    }

    syncBotState(agent, options = {}) {
        if (!agent) return;

        const now = Date.now();
        // Throttle rapid updates to at most once per 800ms unless urgent
        if (now - this.lastSyncTime < 800 && !options.urgent) {
            return;
        }
        this.lastSyncTime = now;

        const bot = agent.bot;
        const botName = (agent.name || 'FLAMEAGI_1').trim();
        const position = bot?.entity?.position ? {
            x: Math.round(bot.entity.position.x),
            y: Math.round(bot.entity.position.y),
            z: Math.round(bot.entity.position.z)
        } : null;

        const health = bot?.health ?? 20;
        const food = bot?.food ?? 20;
        const inventory = this._getInventorySummary(bot);
        const leaderDefense = this._getLeaderDefenseData(bot);
        const currentAction = options.currentAction || agent.currentAction || 'Guarding and surveying environment';

        const statePayload = {
            botName,
            status: bot ? 'online' : 'offline',
            health,
            food,
            position,
            dimension: bot?.game?.dimension || 'overworld',
            currentAction,
            recentActions: this.recentActions,
            inventory,
            leaderDefense,
            updatedAt: new Date().toISOString()
        };

        // 1. Sync to Mindcraft bot profile memory (.bots/FLAMEAGI_1/memory.json)
        const botMemoryPaths = [
            path.resolve('.bots', botName, 'memory.json'),
            path.resolve('bots', botName, 'memory.json'),
            path.resolve('.bots', 'FLAMEAGI_1', 'memory.json')
        ];

        for (const memPath of botMemoryPaths) {
            try {
                this._ensureDir(path.dirname(memPath));
                let memData = {};
                if (fs.existsSync(memPath)) {
                    try {
                        memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
                    } catch {
                        memData = {};
                    }
                }
                memData.botState = statePayload;
                memData.lastSync = statePayload.updatedAt;
                fs.writeFileSync(memPath, JSON.stringify(memData, null, 2), 'utf8');
            } catch (err) {
                // Ignore individual file write errors
            }
        }

        // 2. Sync to FlameAGI state storage (.flame/state/minecraft_state.json)
        const targetStateDirs = [WINPILOT_STATE_DIR, LOCAL_STATE_DIR];
        for (const dir of targetStateDirs) {
            try {
                this._ensureDir(dir);
                const stateFilePath = path.join(dir, 'minecraft_state.json');
                fs.writeFileSync(stateFilePath, JSON.stringify(statePayload, null, 2), 'utf8');
            } catch {
                // Ignore if path not mounted
            }
        }

        // 3. Sync summary into whatsapp_memory.json (flameSharedFacts)
        const whatsappStatePaths = [
            path.join(WINPILOT_STATE_DIR, 'whatsapp_memory.json'),
            path.join(LOCAL_STATE_DIR, 'whatsapp_memory.json')
        ];

        const invText = inventory.heldItem 
            ? `Holding ${inventory.heldItem}. Weapons: [${inventory.weapons.join(', ') || 'None'}]`
            : `Weapons: [${inventory.weapons.join(', ') || 'None'}]`;

        const factPrefix = `[Minecraft Guard: ${botName}]`;
        const updatedFact = `${factPrefix} Target Leader: ${LEADER_NAME} (${leaderDefense.defenseSummary}). Health: ${health}/20, Food: ${food}/20, Coords: ${position ? `(${position.x}, ${position.y}, ${position.z})` : 'Unknown'}. Inv: ${invText}. Last Action: ${currentAction}. Threats Eliminated: ${this.threatsEliminatedCount}.`;

        for (const waPath of whatsappStatePaths) {
            try {
                if (fs.existsSync(waPath)) {
                    const waData = JSON.parse(fs.readFileSync(waPath, 'utf8'));
                    if (Array.isArray(waData.flameSharedFacts)) {
                        const existingIdx = waData.flameSharedFacts.findIndex(f => typeof f === 'string' && f.startsWith(factPrefix));
                        if (existingIdx >= 0) {
                            waData.flameSharedFacts[existingIdx] = updatedFact;
                        } else {
                            waData.flameSharedFacts.push(updatedFact);
                        }
                        fs.writeFileSync(waPath, JSON.stringify(waData, null, 2), 'utf8');
                    }
                }
            } catch {
                // ignore
            }
        }

        // 4. Sync to user home permanent memory ~/.flameagi/memory.json
        try {
            this._ensureDir(HOME_FLAME_DIR);
            const homeMemPath = path.join(HOME_FLAME_DIR, 'minecraft_state.json');
            fs.writeFileSync(homeMemPath, JSON.stringify(statePayload, null, 2), 'utf8');
        } catch {
            // ignore
        }
    }
}

export const memoryBridge = new SharedMemoryBridge();
export default memoryBridge;

