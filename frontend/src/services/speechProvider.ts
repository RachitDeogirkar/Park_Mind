export type VoiceLangCode = 'en-IN' | 'hi-IN' | 'mr-IN';

export interface SpeechCallbacks {
  onTranscript: (transcript: string, isFinal: boolean) => void;
  onError: (reason: string) => void;
  onEnd: () => void;
}

export interface SpeechProvider {
  readonly name: string;
  isRecognitionSupported: () => boolean;
  isSynthesisSupported: () => boolean;
  startListening: (lang: VoiceLangCode, callbacks: SpeechCallbacks) => void;
  stop: () => void;
  speak: (text: string, lang: VoiceLangCode) => void;
}

export class BrowserWebSpeechProvider implements SpeechProvider {
  readonly name = 'browser_web_speech';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private activeRecognition: any = null;

  private getRecognitionCtor(): (new () => unknown) | undefined {
    const w = window as unknown as {
      SpeechRecognition?: new () => unknown;
      webkitSpeechRecognition?: new () => unknown;
    };
    return w.SpeechRecognition || w.webkitSpeechRecognition;
  }

  isRecognitionSupported(): boolean {
    return Boolean(this.getRecognitionCtor());
  }

  isSynthesisSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  startListening(lang: VoiceLangCode, callbacks: SpeechCallbacks): void {
    const Ctor = this.getRecognitionCtor();
    if (!Ctor) {
      callbacks.onError('Speech recognition is not supported in this browser.');
      return;
    }

    try {
      this.stop();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rec: any = new Ctor();
      rec.lang = lang;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: {
        results: ArrayLike<{ isFinal?: boolean } & ArrayLike<{ transcript: string }>>;
      }) => {
        const lastIdx = event.results.length - 1;
        const result = event.results[lastIdx];
        const transcript = result?.[0]?.transcript ?? '';
        callbacks.onTranscript(transcript, Boolean(result?.isFinal));
      };

      rec.onerror = (evt: { error?: string }) => {
        callbacks.onError(evt?.error || 'Voice recognition failed');
      };

      rec.onend = () => {
        this.activeRecognition = null;
        callbacks.onEnd();
      };

      this.activeRecognition = rec;
      rec.start();
    } catch {
      callbacks.onError('Unable to start microphone capture.');
    }
  }

  stop(): void {
    if (this.activeRecognition) {
      try {
        this.activeRecognition.stop();
      } catch {
        // Ignore stop errors
      }
      this.activeRecognition = null;
    }
  }

  speak(text: string, lang: VoiceLangCode): void {
    if (!this.isSynthesisSupported() || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore TTS synthesis errors
    }
  }
}

/**
 * Placeholder abstraction for server-side Speech-to-Text (e.g., Whisper / Cloud STT).
 * Can replace BrowserWebSpeechProvider without changing map or search components.
 */
export class ServerSpeechProvider implements SpeechProvider {
  readonly name = 'server_stt_stub';

  isRecognitionSupported(): boolean {
    return false;
  }

  isSynthesisSupported(): boolean {
    return false;
  }

  startListening(_lang: VoiceLangCode, callbacks: SpeechCallbacks): void {
    callbacks.onError('Server-side STT endpoint is not configured yet.');
  }

  stop(): void {
    // No-op
  }

  speak(): void {
    // No-op
  }
}

export const speechProvider: SpeechProvider = new BrowserWebSpeechProvider();
