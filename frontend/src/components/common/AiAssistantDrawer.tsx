import React, { useState } from 'react';
import { ArrowRight, Bot, Loader2, Send, ShieldCheck, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useParkMind } from '@/services/ParkMindContext';
import { apiAssistantChat } from '@/services/api';

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelectZone?: (zoneId: string) => void;
  userCoords?: [number, number];
  selectedZoneId?: string | null;
}

interface ChatEntry {
  id: string;
  sender: 'assistant' | 'user';
  text: string;
  sourceTag?: string;
  recommendedZoneId?: string;
  recommendedZoneName?: string;
}

const QUICK_PROMPTS = [
  'Find nearby available parking',
  'Explain parking status colours',
  'Explain availability of this zone',
  'How do parking reports & Exit Signal work?',
  'How does navigation avoid restricted roads?',
];

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  open,
  onClose,
  onSelectZone,
  userCoords,
  selectedZoneId,
}) => {
  const { zones, apiConnected } = useParkMind();
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'PARKMIND Assistant (DB-Grounded). Ask about nearby Nagpur pilot zones, status colours, reports, navigation, or how sessions & grace periods work.',
      sourceTag: 'grounded',
    },
  ]);

  if (!open) return null;

  const fallbackGroundedReply = (query: string): ChatEntry => {
    const q = query.toLowerCase();
    if (q.includes('colour') || q.includes('color')) {
      return {
        id: `ai-${Date.now()}`,
        sender: 'assistant',
        text: 'Green (AVAILABLE) = free spaces; Red (OCCUPIED) = full; Orange (VACATING_SOON) = user reported leaving (not guaranteed); Grey (UNKNOWN) = stale/conflicting; Purple (RESTRICTED) = unverified or not permitted.',
        sourceTag: 'local_fallback',
      };
    }
    if (!apiConnected) {
      const openZone = zones.find((z) => z.status === 'available');
      return {
        id: `ai-${Date.now()}`,
        sender: 'assistant',
        text: openZone
          ? `Backend API offline — using local simulated state: ${openZone.name} (${openZone.areaName}) currently shows ${openZone.availableSlots}/${openZone.totalCapacity} open bays.`
          : 'Backend API offline and no available simulated zones are currently open.',
        sourceTag: 'local_fallback',
        recommendedZoneId: openZone?.id,
        recommendedZoneName: openZone?.name,
      };
    }
    return {
      id: `ai-${Date.now()}`,
      sender: 'assistant',
      text: 'Live backend assistant data is temporarily unavailable. Please check your connection and try again.',
      sourceTag: 'unavailable',
    };
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatEntry = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInput('');
    setLoading(true);

    try {
      const numericSelectedId =
        selectedZoneId && /^\d+$/.test(selectedZoneId) ? Number(selectedZoneId) : undefined;
      const res = await apiAssistantChat({
        message: text,
        user_lat: userCoords?.[1],
        user_lng: userCoords?.[0],
        selected_zone_id: numericSelectedId,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'assistant',
          text: res.reply,
          sourceTag: res.source,
          recommendedZoneId: res.recommended_zone_id
            ? String(res.recommended_zone_id)
            : undefined,
          recommendedZoneName: res.recommended_zone_name ?? undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [...prev, fallbackGroundedReply(text)]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-end bg-slate-950/35 sm:p-4">
      <div className="flex h-[80vh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-floating animate-slide-up sm:h-[560px] sm:max-w-sm sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-navy-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold tracking-tight">Parking Assistant</h3>
              <p className="flex items-center gap-1 text-[10px] text-teal-300">
                <ShieldCheck className="h-3 w-3" />
                DB-Grounded · No Invented Data
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close AI Assistant"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50 p-3.5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.sender === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-800'
                }`}
              >
                {msg.text}
                {msg.sourceTag && msg.sender === 'assistant' && (
                  <span className="mt-1 block font-mono text-[9px] text-slate-400">
                    source: {msg.sourceTag}
                  </span>
                )}
              </div>
              {msg.recommendedZoneId && (
                <button
                  type="button"
                  onClick={() => {
                    if (onSelectZone) {
                      onSelectZone(msg.recommendedZoneId!);
                      onClose();
                    } else {
                      navigate(`/driver/zones/${msg.recommendedZoneId}`);
                      onClose();
                    }
                  }}
                  className="mt-1 inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                >
                  Open {msg.recommendedZoneName || 'Recommended Zone'}
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
              Checking live backend parking records...
            </div>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto border-t border-slate-200 bg-white px-3 py-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => handleSend(q)}
              className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about availability, colours, reports..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-navy-900 outline-none focus:border-teal-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-white hover:bg-navy-800 disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
