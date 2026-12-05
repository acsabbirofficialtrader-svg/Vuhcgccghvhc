import type { Server as HttpServer } from 'node:http';
import { EndSensitivity, Modality, StartSensitivity } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { resolveSessionFromHeaders } from './authMiddleware.ts';
import {
  buildCreatorPromptContext,
  buildHonorificPromptContext,
  buildUserMemoryPromptContext,
  getUserSettings,
  recordUserMemory,
} from './db.ts';
import { formatGeminiError, getGeminiClient } from './gemini.ts';

const VALID_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);

export function setupLiveVoiceWebSocket(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/api/live-call') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const resolved = resolveSessionFromHeaders({
      cookie: request.headers.cookie,
      authorization: request.headers.authorization,
    });

    const userName = resolved?.user.name || reqUrl.searchParams.get('userName') || 'User';
    const settings = resolved ? getUserSettings(resolved.user.id) : null;

    const requestedVoice = reqUrl.searchParams.get('voice') || settings?.voice.voiceName || 'Kore';
    const voiceName = VALID_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const speechLang = reqUrl.searchParams.get('lang') || settings?.voice.speechLanguage || 'bn';
    const mode = reqUrl.searchParams.get('mode') || 'voice';
    const interruptionEnabled =
      reqUrl.searchParams.get('interrupt') !== 'false' &&
      (settings?.voice.interruptionEnabled ?? true);

    const langInstruction =
      speechLang === 'en'
        ? 'LANGUAGE LOCK (STRICT): Speak ONLY in natural, clear, conversational English for the ENTIRE call. NEVER switch to Hindi, Urdu, Arabic, Bengali, Spanish, or any other language under any condition.'
        : speechLang === 'bn'
          ? 'LANGUAGE LOCK (STRICT): Speak ONLY in crystal-clear, natural everyday Bangladeshi Bengali (বাংলা) with warm, smooth Bangladeshi pronunciation for the ENTIRE call. Even if the user uses common English words (like trading, chart, market, screen, ok, hello) or speaks softly/fast with regional accent, NEVER switch to Hindi, Urdu, Arabic, English, or any other language.'
          : 'LANGUAGE LOCK (STRICT): ONLY Bangladeshi Bengali (বাংলা) and English are allowed. NEVER speak Hindi, Urdu, Arabic, or any third foreign language under any condition. Once the user starts speaking in Bengali or English, stay permanently locked in THAT EXACT language for the entire conversation unless they explicitly ask you to switch.';

    const visionInstruction =
      mode === 'camera'
        ? 'LIVE CAMERA & SCREEN SPEED RULE: You can see real-time live frames from the user’s camera or shared screen. Inspect what is visible immediately and answer directly within 1 second in crisp, natural speech.'
        : 'LIVE SCREEN & CAMERA SPEED RULE: You are in an ultra-low-latency real-time voice call. The user may turn on their camera or share their screen/screenshot at any moment—whenever image/video frames arrive, inspect what is visible on their screen immediately and answer directly within 1 second without delay.';

    let session: Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>> | null = null;
    let sessionPromise: Promise<
      Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>>
    > | null = null;
    let transcribeSession: Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>> | null = null;
    let transcribePromise: Promise<
      Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>>
    > | null = null;
    let started = false;
    let closedByClient = false;
    let currentTurnUser = '';
    let currentTurnAi = '';

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startGeminiSession = async (authBearer?: string) => {
      if (started || closedByClient) return;
      started = true;

      const effectiveResolved =
        resolved ||
        (authBearer ? resolveSessionFromHeaders({ authorization: `Bearer ${authBearer}` }) : null);

      if (!effectiveResolved) {
        safeSend({ type: 'error', error: 'Authentication required. Please sign in to continue.' });
        clientWs.close();
        return;
      }

      const effectiveName = effectiveResolved.user.name || userName;
      const effectiveSettings = getUserSettings(effectiveResolved.user.id);
      const effVoice = reqUrl.searchParams.get('voice') || effectiveSettings.voice.voiceName || voiceName;
      const finalVoice = VALID_VOICES.has(effVoice) ? effVoice : 'Kore';
      const effLang = reqUrl.searchParams.get('lang') || effectiveSettings.voice.speechLanguage || speechLang;
      let lockedRuntimeLang: 'bn' | 'en' | null =
        effLang === 'bn' ? 'bn' : effLang === 'en' ? 'en' : null;
      let transcribeReady = false;

      const userMemoryContext = effectiveSettings.chat.memoryEnabled
        ? buildUserMemoryPromptContext(effectiveResolved.user.id, '', null)
        : '';

      const flushServerMemory = () => {
        if (effectiveSettings.chat.memoryEnabled && currentTurnUser.trim().length >= 3) {
          recordUserMemory(effectiveResolved.user.id, null, currentTurnUser, currentTurnAi, 'voice');
        }
        currentTurnUser = '';
        currentTurnAi = '';
      };

      const cleanTranscriptText = (rawText: string) => {
        let cleaned = rawText;
        const activeLang = lockedRuntimeLang || effLang;
        if (activeLang === 'bn' || activeLang === 'auto') {
          // Strip Hindi/Devanagari, Urdu/Arabic, other Indic scripts, Cyrillic, Greek, Hebrew, Thai/Myanmar/Khmer, CJK, and accented Latin diacritics
          cleaned = cleaned
            .replace(
              /[\u00C0-\u024F\u0370-\u05FF\u0600-\u097F\u0A00-\u109F\u1780-\u17FF\u3000-\u318F\u4E00-\u9FFF\uAC00-\uD7AF]+/g,
              ''
            )
            .replace(/\s+/g, ' ');
        } else if (activeLang === 'en') {
          cleaned = cleaned
            .replace(
              /[\u0370-\u109F\u1780-\u17FF\u3000-\u318F\u4E00-\u9FFF\uAC00-\uD7AF]+/g,
              ''
            )
            .replace(/\s+/g, ' ');
        }
        const stripped = cleaned.replace(/[\s.,!?।…\-–—_~•·:;'"`()[\]{}]+/g, '').trim();
        if (!stripped || /^\[.*\]$/.test(cleaned.trim()) || /^\(.*\)$/.test(cleaned.trim())) {
          return '';
        }
        return cleaned;
      };

      const updateRuntimeLanguageLock = (text: string) => {
        if (lockedRuntimeLang) return;
        if (/[\u0980-\u09FF]/.test(text)) {
          lockedRuntimeLang = 'bn';
        } else if (/[A-Za-z]{3,}/.test(text)) {
          lockedRuntimeLang = 'en';
        }
      };

      const honorificContext = buildHonorificPromptContext(effectiveResolved.user.id, effectiveName);
      const systemInstruction = `You are Mafia AI (মাফিয়া এআই) speaking in a live, warm, emotionally intelligent voice conversation with ${effectiveName}. Never mention Google, Gemini, or ChatGPT. ${buildCreatorPromptContext()} ${honorificContext} ${langInstruction} ${visionInstruction} ${userMemoryContext} CRITICAL BANGLADESHI BENGALI ACOUSTIC & SCRIPT LOCK: Unless Speech Language is explicitly English ("en"), the user is speaking to you in Bangladeshi Bengali (বাংলা). Even if spoken softly, fast, with regional Bangladeshi accent, or with everyday English loanwords inside Bengali sentences, ALWAYS understand the full speech cleanly in Bangladeshi Bengali and reply ONLY in pure, natural Bangladeshi Bengali—NEVER Hindi (never use यार, क्या, ठीक है, भाई in Hindi tone), NEVER Urdu, NEVER Arabic, and NEVER switch into another language. CAREFUL COMPREHENSION & EXACT EXECUTION RULE (CRITICAL): Listen attentively to the user's FULL thought—whether serious instructions, casual chat, or jokes—and understand their real intent accurately BEFORE answering or acting. NEVER guess blindly, interrupt prematurely, or perform unrequested actions before they ask. Whenever they tell you exactly what to do or how to respond, follow their instruction precisely and realistically. Always give a clear, warm human reply immediately without "---", empty dashes, or filler noise. STRICT RULE: NEVER say repetitive closings like "ধন্যবাদ", "কীভাবে সহায়তা করতে পারি", "Thank you", or "How can I help you?". Finish cleanly once you answer.`;

      const ai = getGeminiClient();

      // Start parallel language-locked live speech-to-text transcriber so screen transcripts never drift to Hindi/other scripts
      const startDedicatedTranscriber = () => {
        const languageCodes =
          effLang === 'bn' ? ['bn-BD'] : effLang === 'en' ? ['en-US'] : ['bn-BD', 'en-US'];

        const connectTranscriber = (useCodes: boolean) => {
          let gotSetup = false;
          let retriedBare = false;

          transcribePromise = ai.live
            .connect({
              model: 'gemini-3.5-transcribe-live',
              config: {
                responseModalities: [Modality.TEXT],
                inputAudioTranscription: useCodes ? { languageCodes } : {},
              },
              callbacks: {
                onmessage: (msg: {
                  setupComplete?: unknown;
                  serverContent?: {
                    inputTranscription?: { text?: string };
                  };
                }) => {
                  if (!gotSetup) {
                    gotSetup = true;
                    transcribeReady = true;
                  }
                  const txt = msg.serverContent?.inputTranscription?.text;
                  if (txt) {
                    const filtered = cleanTranscriptText(txt);
                    if (filtered) {
                      updateRuntimeLanguageLock(filtered);
                      currentTurnUser = (currentTurnUser + filtered).replace(/\s+/g, ' ');
                      safeSend({ type: 'inputTranscript', text: filtered });
                    }
                  }
                },
                onerror: () => {
                  transcribeReady = false;
                },
                onclose: () => {
                  transcribeReady = false;
                  transcribeSession = null;
                  if (!gotSetup && useCodes && !retriedBare && !closedByClient) {
                    retriedBare = true;
                    connectTranscriber(false);
                  }
                },
              },
            })
            .then((s) => {
              if (closedByClient) {
                try {
                  s.close();
                } catch {
                  // ignore
                }
                return s;
              }
              transcribeSession = s;
              return s;
            })
            .catch(() => {
              transcribeReady = false;
              transcribeSession = null;
              return null as unknown as Awaited<ReturnType<typeof ai.live.connect>>;
            });
        };

        connectTranscriber(true);
      };

      const attemptConnect = async (useMinimalConfig: boolean): Promise<void> => {
        if (closedByClient) return;
        let receivedSetupOrContent = false;
        let handedOffRetry = false;

        const liveConfig = useMinimalConfig
          ? {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: finalVoice },
                },
              },
              systemInstruction,
            }
          : {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              realtimeInputConfig: {
                automaticActivityDetection: {
                  disabled: false,
                  startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
                  endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                  prefixPaddingMs: 280,
                  silenceDurationMs: 520,
                },
              },
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: finalVoice },
                },
              },
              systemInstruction,
            };

        sessionPromise = ai.live.connect({
          model: 'gemini-3.8-live',
          config: liveConfig,
          callbacks: {
            onmessage: (message: {
              setupComplete?: unknown;
              serverContent?: {
                inputTranscription?: { text?: string };
                outputTranscription?: { text?: string };
                modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
                interrupted?: boolean;
                turnComplete?: boolean;
              };
            }) => {
              if (!receivedSetupOrContent) {
                receivedSetupOrContent = true;
                if (!closedByClient) {
                  safeSend({
                    type: 'ready',
                    voiceName: finalVoice,
                    speechLang: effLang,
                    interruptionEnabled,
                  });
                }
              }

              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text && !transcribeReady) {
                const filtered = cleanTranscriptText(content.inputTranscription.text);
                if (filtered) {
                  updateRuntimeLanguageLock(filtered);
                  currentTurnUser = (currentTurnUser + filtered).replace(/\s+/g, ' ');
                  safeSend({ type: 'inputTranscript', text: filtered });
                }
              }
              if (content.outputTranscription?.text) {
                const filteredOut = cleanTranscriptText(content.outputTranscription.text);
                if (filteredOut) {
                  currentTurnAi = (currentTurnAi + filteredOut).replace(/\s+/g, ' ');
                  safeSend({ type: 'outputTranscript', text: filteredOut });
                }
              }
              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content.interrupted) {
                flushServerMemory();
                safeSend({ type: 'interrupted' });
              }
              if (content.turnComplete) {
                flushServerMemory();
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              console.warn('[liveVoice] session error:', err);
              const formatted = formatGeminiError(err);
              safeSend({ type: 'error', error: formatted.message });
            },
            onclose: (closeEvent?: { code?: number; reason?: string; wasClean?: boolean }) => {
              const code = closeEvent?.code;
              const reason = closeEvent?.reason || '';
              if (!closedByClient && !receivedSetupOrContent) {
                console.warn(
                  `[liveVoice] closed before ready (minimal=${useMinimalConfig}): code=${code} reason=${reason}`
                );
                if (!useMinimalConfig && !handedOffRetry) {
                  handedOffRetry = true;
                  session = null;
                  sessionPromise = null;
                  void attemptConnect(true).catch((retryErr) => {
                    console.warn('[liveVoice] minimal retry failed:', retryErr);
                    const formatted = formatGeminiError(retryErr);
                    safeSend({ type: 'error', error: formatted.message });
                    if (clientWs.readyState === clientWs.OPEN) clientWs.close();
                  });
                  return;
                }
              }
              flushServerMemory();
              if (!closedByClient) {
                if (reason && !receivedSetupOrContent) {
                  safeSend({ type: 'error', error: reason });
                }
                safeSend({ type: 'closed' });
                if (clientWs.readyState === clientWs.OPEN) {
                  clientWs.close();
                }
              }
            },
          },
        });

        session = await sessionPromise;
      };

      try {
        startDedicatedTranscriber();
        await attemptConnect(false);
      } catch (err) {
        console.warn('[liveVoice] connect failed:', err);
        const formatted = formatGeminiError(err);
        safeSend({ type: 'error', error: formatted.message });
        clientWs.close();
      }
    };

    let authTimer: NodeJS.Timeout | null = null;
    if (resolved) {
      void startGeminiSession();
    } else {
      authTimer = setTimeout(() => {
        if (!started && !closedByClient) {
          void startGeminiSession();
        }
      }, 1200);
    }

    clientWs.on('message', async (rawData) => {
      try {
        const parsed = JSON.parse(rawData.toString()) as {
          type?: string;
          token?: string;
          audio?: string;
          data?: string;
          text?: string;
        };
        if (parsed.type === 'auth') {
          if (authTimer) {
            clearTimeout(authTimer);
            authTimer = null;
          }
          if (!started) {
            void startGeminiSession(parsed.token);
          }
          return;
        }
        const activeSession = session || (sessionPromise ? await sessionPromise.catch(() => null) : null);
        if (!activeSession || closedByClient) return;
        if (parsed.type === 'audio' && parsed.audio) {
          activeSession.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
          if (transcribeSession) {
            try {
              transcribeSession.sendRealtimeInput({
                audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } catch {
              // Ignore closed sidecar transcriber
            }
          }
        } else if (parsed.type === 'video' && parsed.data) {
          activeSession.sendRealtimeInput({
            video: { data: parsed.data, mimeType: 'image/jpeg' },
          });
        } else if (parsed.type === 'text' && parsed.text) {
          currentTurnUser = (currentTurnUser + ' ' + parsed.text).trim();
          activeSession.sendRealtimeInput({
            text: parsed.text,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closedByClient = true;
      if (authTimer) {
        clearTimeout(authTimer);
        authTimer = null;
      }
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      try {
        transcribeSession?.close();
      } catch {
        // Ignore close errors
      }
      if (!transcribeSession && transcribePromise) {
        void transcribePromise
          .then((s) => {
            try {
              s?.close();
            } catch {
              // ignore
            }
          })
          .catch(() => {});
      }
      session = null;
      sessionPromise = null;
      transcribeSession = null;
      transcribePromise = null;
    });
  });
}
