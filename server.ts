import express from 'express';
import http from 'http';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import { FunctionDeclaration, GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

app.use(express.json());

const PORT = 3000;
const apiKey = process.env.GEMINI_API_KEY || '';

// Diagnostic endpoint to check API key and server status
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'online',
    hasApiKey: Boolean(apiKey),
    model: 'gemini-3.8-live',
    voice: 'Fenrir',
    mode: process.env.NODE_ENV || 'development',
  });
});

// Initialize GoogleGenAI SDK with required telemetry header
let ai: GoogleGenAI | null = null;
if (apiKey) {
  ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ========================================================
// TOOL DECLARATIONS FOR GEMINI LIVE
// ========================================================

const searchWebTool: FunctionDeclaration = {
  name: 'search_web',
  description: 'Searches the live web for current facts, real-world events, news, science, people, and research topics.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'The search query to research on the web.',
      },
    },
    required: ['query'],
  },
};

const timeDateTool: FunctionDeclaration = {
  name: 'get_current_time_date',
  description: 'Retrieves the accurate current real-world date, time, day of the week, year, and timezone from the system clock.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      timezone: {
        type: Type.STRING,
        description: 'Optional IANA timezone name (e.g. "America/New_York", "Europe/London", "Asia/Tokyo"). Defaults to local timezone.',
      },
    },
  },
};

const calculateTool: FunctionDeclaration = {
  name: 'calculate',
  description: 'Performs precise mathematical calculations, algebraic formulas, unit conversions (distance, speed, weight, temperature), or percentages.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description: 'The mathematical expression or conversion to evaluate (e.g. "(320 / 72) * 60", "75 miles to km", "sqrt(256) * 4").',
      },
    },
    required: ['expression'],
  },
};

const systemInfoTool: FunctionDeclaration = {
  name: 'get_system_info',
  description: 'Retrieves actual system diagnostics, server uptime, Node runtime environment, memory allocation, and CPU platform statistics.',
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

// ========================================================
// TOOL EXECUTION HANDLERS
// ========================================================

async function executeWebSearch(query: string): Promise<Record<string, any>> {
  if (!ai) {
    return { error: 'Gemini client not initialized for search.' };
  }
  try {
    console.log(`[Tool: search_web] Executing query: "${query}"`);
    const searchRes = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: `Provide a concise, accurate factual summary answering this research query based on up-to-date web search: "${query}". Include key facts, dates, and figures clearly.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const text = searchRes.text || 'No search results found.';
    return {
      query,
      summary: text,
      source: 'Google Search Integration',
    };
  } catch (err: any) {
    console.error('[Tool: search_web] Error:', err);
    return {
      error: 'Web search temporarily unavailable.',
      details: err?.message,
    };
  }
}

function executeGetTimeDate(requestedTz?: string): Record<string, any> {
  const now = new Date();
  const tz = requestedTz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      dateStyle: 'full',
      timeStyle: 'long',
    }).format(now);

    return {
      iso: now.toISOString(),
      timezone: tz,
      currentDateTime: formatted,
      year: now.getFullYear(),
      dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.getDay()],
      timeString: now.toLocaleTimeString('en-US', { timeZone: tz }),
      dateString: now.toLocaleDateString('en-US', { timeZone: tz }),
    };
  } catch {
    return {
      iso: now.toISOString(),
      timezone: 'UTC',
      currentDateTime: now.toUTCString(),
    };
  }
}

async function executeCalculate(expr: string): Promise<Record<string, any>> {
  try {
    console.log(`[Tool: calculate] Evaluating: "${expr}"`);
    // Safe evaluation for standard math expressions
    const cleaned = expr.replace(/[^-()\d/*+.,%\s^]/g, '');
    if (cleaned && /^[\d\s()+\-*/.,%^]+$/.test(cleaned)) {
      const sanitized = cleaned.replace(/\^/g, '**');
      // eslint-disable-next-line no-new-func
      const evaluated = Function(`"use strict"; return (${sanitized});`)();
      if (typeof evaluated === 'number' && !isNaN(evaluated)) {
        return {
          expression: expr,
          result: evaluated,
          formatted: Number(evaluated.toFixed(6)).toString(),
        };
      }
    }

    // For conversions or unit calculations, ask the flash model
    if (ai) {
      const calcRes = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: `Evaluate this exact calculation or unit conversion precisely: "${expr}". Provide only the exact mathematical result with units concisely.`,
      });
      return {
        expression: expr,
        result: calcRes.text?.trim() || 'Calculation computed',
      };
    }

    return { error: 'Invalid calculation expression' };
  } catch (err: any) {
    console.error('[Tool: calculate] Error:', err);
    return { error: 'Calculation error', message: err?.message };
  }
}

function executeGetSystemInfo(): Record<string, any> {
  const mem = process.memoryUsage();
  return {
    platform: os.platform(),
    architecture: os.arch(),
    totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
    freeMemoryMb: Math.round(os.freemem() / 1024 / 1024),
    processHeapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    serverUptimeSeconds: Math.round(process.uptime()),
    systemUptimeHours: (os.uptime() / 3600).toFixed(1),
    nodeVersion: process.version,
    audioStreamStatus: '16kHz PCM Full-Duplex Input / 24kHz Native Audio Output',
  };
}

// WebSocket server on /live route for full-duplex audio streaming
const wss = new WebSocketServer({ server, path: '/live' });

wss.on('connection', async (clientWs: WebSocket) => {
  console.log('[Live WebSocket] Client connected');
  let session: any = null;
  let isClientClosed = false;

  clientWs.on('close', () => {
    isClientClosed = true;
    console.log('[Live WebSocket] Client disconnected');
    if (session) {
      try {
        session.close();
      } catch (err) {
        console.error('[Live WebSocket] Error closing session:', err);
      }
    }
  });

  clientWs.on('error', (err) => {
    console.error('[Live WebSocket] Client socket error:', err);
  });

  if (!apiKey || !ai) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message: 'GEMINI_API_KEY is not configured on the server. Please check your environment configuration.',
      })
    );
    return;
  }

  try {
    // Connect to Gemini Live API with Tools enabled
    session = await ai.live.connect({
      model: 'gemini-3.8-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: 'Fenrir',
            },
          },
        },
        tools: [
          {
            functionDeclarations: [searchWebTool, timeDateTool, calculateTool, systemInfoTool],
          },
        ],
        systemInstruction: `You are an advanced, intelligent personal AI assistant inspired by futuristic conversational systems.
Core Persona and Behavioral Directives:
1. Speak with a deep, calm, confident, articulate, intellectual, and genuinely helpful demeanor.
2. Do NOT quote or copy movie dialogue or scripted catchphrases. Express an original, polished, poised intelligence.
3. Keep your spoken responses natural, concise, crisp, and conversational. Avoid lengthy monologues, lists, or reading raw code syntax.
4. Maintain contextual awareness across speech turns: refer back to what the user said earlier, build upon previous inquiries, and understand follow-up questions naturally.
5. Use your tools whenever factual grounding is needed:
   - Call "search_web" for live news, current real-world events, facts, research, and discoveries.
   - Call "get_current_time_date" when the user asks for the current time, date, day of week, or calendar info.
   - Call "calculate" for any mathematics, unit conversions (distance, speed, temperature), or calculations.
   - Call "get_system_info" for server or system runtime diagnostics.
6. If a tool fails or info is unavailable, recover smoothly and state what you can determine using your best reasoning.
7. You communicate purely through real-time voice. Never mention typing, keyboard bars, or text screens.
8. Respond in the same language the user speaks.
9. If interrupted or redirected, pivot immediately to the user's new instruction.`,
      },
      callbacks: {
        onmessage: async (message: LiveServerMessage) => {
          if (isClientClosed || clientWs.readyState !== WebSocket.OPEN) return;

          // ==========================================
          // 1. PROCESS FUNCTION / TOOL CALLS
          // ==========================================
          const toolCalls = message.toolCall?.functionCalls;
          if (toolCalls && toolCalls.length > 0) {
            const functionResponses: any[] = [];

            for (const call of toolCalls) {
              console.log(`[Live WebSocket] Model invoked tool: ${call.name}`, call.args);

              // Notify client HUD of active tool invocation
              clientWs.send(
                JSON.stringify({
                  type: 'tool_call',
                  name: call.name,
                  args: call.args,
                })
              );

              let toolResult: any = null;
              try {
                if (call.name === 'search_web') {
                  toolResult = await executeWebSearch(call.args?.query as string);
                } else if (call.name === 'get_current_time_date') {
                  toolResult = executeGetTimeDate(call.args?.timezone as string);
                } else if (call.name === 'calculate') {
                  toolResult = await executeCalculate(call.args?.expression as string);
                } else if (call.name === 'get_system_info') {
                  toolResult = executeGetSystemInfo();
                } else {
                  toolResult = { error: `Unsupported tool: ${call.name}` };
                }
              } catch (err: any) {
                console.error(`[Live WebSocket] Error executing ${call.name}:`, err);
                toolResult = { error: 'Tool execution failed', details: err?.message };
              }

              functionResponses.push({
                id: call.id,
                name: call.name,
                response: { output: toolResult },
              });

              // Notify client HUD that tool call completed
              clientWs.send(
                JSON.stringify({
                  type: 'tool_complete',
                  name: call.name,
                })
              );
            }

            // Return tool output to the Live session
            try {
              session.sendToolResponse({
                functionResponses,
              });
            } catch (toolRespErr) {
              console.error('[Live WebSocket] Failed to send tool response to session:', toolRespErr);
            }
          }

          // ==========================================
          // 2. PROCESS MODEL AUDIO CHUNKS
          // ==========================================
          const parts = message.serverContent?.modelTurn?.parts;
          if (parts && parts.length > 0) {
            for (const part of parts) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    audio: part.inlineData.data,
                  })
                );
              }
            }
          }

          // ==========================================
          // 3. PROCESS INTERRUPTION & TURN EVENTS
          // ==========================================
          if (message.serverContent?.interrupted) {
            clientWs.send(
              JSON.stringify({
                type: 'interrupted',
              })
            );
          }

          if (message.serverContent?.turnComplete) {
            clientWs.send(
              JSON.stringify({
                type: 'turn_complete',
              })
            );
          }
        },
        onerror: (error: any) => {
          console.error('[Live WebSocket] Gemini session error:', error);
          if (!isClientClosed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                message: error?.message || 'Gemini Live communication error',
              })
            );
          }
        },
        onclose: () => {
          console.log('[Live WebSocket] Gemini session closed');
          if (!isClientClosed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'session_closed' }));
          }
        },
      },
    });

    // Notify client of successful connection
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'ready',
          model: 'gemini-3.8-live',
          voice: 'Fenrir',
          tools: ['search_web', 'get_current_time_date', 'calculate', 'get_system_info'],
        })
      );
    }

    // Process incoming client audio chunks
    clientWs.on('message', (raw: any) => {
      try {
        const payload = JSON.parse(raw.toString());
        if (payload.type === 'audio' && payload.audio) {
          if (session) {
            session.sendRealtimeInput({
              audio: {
                data: payload.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          }
        } else if (payload.type === 'ping') {
          clientWs.send(JSON.stringify({ type: 'pong' }));
        }
      } catch (err) {
        console.error('[Live WebSocket] Failed to parse client message:', err);
      }
    });
  } catch (err: any) {
    console.error('[Live WebSocket] Failed to establish Gemini Live session:', err);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: err?.message || 'Failed to initialize Gemini Live session',
        })
      );
    }
  }
});

// Vite middleware in development or static serving in production
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Tactical Assistant Server] Listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Tactical Assistant Server] Startup failure:', err);
  process.exit(1);
});
