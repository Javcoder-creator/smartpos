import React, { useState, useRef, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X, Send, Trash2, Bot, User as UserIcon } from 'lucide-react';
import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  engine?: string;
}

const SUPER_ADMIN_QUICK_QUESTIONS = [
  "Platformada jami nechta do'kon bor?",
  "Qaysi do'konlarning obunasi tugayapti?",
  "Tariflar bo'yicha statistika",
  'Obunani uzaytirish uchun Telegram xabar yozib ber',
];

const OWNER_QUICK_QUESTIONS = [
  'Bugungi savdo va sof foydam',
  'Qaysi tovarlardan zakup qilish kerak?',
  "Eng ko'p sotilgan tovarlar",
  "Eng ko'p qarzdor mijozlar",
];

const MANAGER_QUICK_QUESTIONS = [
  'Bugungi savdo holati',
  'Qaysi tovarlardan zakup qilish kerak?',
  "Eng ko'p sotilgan tovarlar",
  "Eng ko'p qarzdor mijozlar",
];

const CASHIER_QUICK_QUESTIONS = [
  'Kamera skaner qanday ishlaydi?',
  "Internet o'chsa nima qilaman?",
  'Tovarni qanday qaytaraman?',
];

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, partIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={partIdx} className="font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={partIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export const AiAssistantWidget: React.FC = () => {
  const { user } = useAuthStore();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const role = user?.role || 'cashier';
  const isPosPage = location.pathname.startsWith('/pos');

  const quickQuestions =
    role === 'super_admin'
      ? SUPER_ADMIN_QUICK_QUESTIONS
      : role === 'cashier'
      ? CASHIER_QUICK_QUESTIONS
      : role === 'manager'
      ? MANAGER_QUICK_QUESTIONS
      : OWNER_QUICK_QUESTIONS;

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen, messages, isLoading]);

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textToSend) setInput('');
    setIsLoading(true);

    try {
      const historyPayload = nextMessages.slice(-8, -1).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await api.post('/ai/chat', {
        message: trimmed,
        history: historyPayload,
      });

      const data = res.data?.data || {};
      const replyText =
        data.reply || 'Javob olishda kutilmagan holat yuz berdi. Qayta urinib ko‘ring.';

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: replyText,
          engine: data.engine,
        },
      ]);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        'AI yordamchi bilan bog‘lanishda xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ ${errMsg}`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage();
  };

  const clearChat = () => {
    setMessages([]);
  };

  return (
    <div className="print:hidden">
      {/* Chat Drawer */}
      {isOpen && (
        <div
          className="fixed bottom-20 right-3 sm:right-5 z-40 w-[calc(100vw-24px)] sm:w-96 h-[520px] max-h-[78vh] bg-white rounded-2xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden"
          role="dialog"
          aria-label="DokonPro AI Yordamchi"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0F2442] via-[#153560] to-emerald-600 text-white px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold leading-tight truncate">
                  DokonPro AI Yordamchi
                </h3>
                <p className="text-[11px] text-emerald-100/90 truncate">
                  {role === 'super_admin'
                    ? 'Platforma va do‘kon AI tahlilchisi'
                    : role === 'cashier'
                    ? 'Kassa bo‘yicha yordamchi'
                    : 'Jonli do‘kon tahlilchisi'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearChat}
                  title="Suhbatni tozalash"
                  className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Yopish"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-gray-50/70">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="bg-white border border-gray-200/80 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm text-gray-700 shadow-xs">
                    <p className="font-medium text-gray-900 mb-1">
                      Assalomu alaykum{user?.firstName ? `, ${user.firstName}` : ''}!
                    </p>
                    <p className="text-xs leading-relaxed text-gray-600">
                      {role === 'super_admin'
                        ? 'Men butun DokonPro platformasi (jami do‘konlar, obunasi tugayotganlar, tariflar, yangi mijozlar) hamda o‘z do‘koningiz bo‘yicha jonli tahlil beraman.'
                        : role === 'cashier'
                        ? 'Men DokonPro kassa yordamchisiman. Kamera skaner, chek chiqarish, oflayn savdo yoki qaytarish bo‘yicha savol bering.'
                        : 'Men do‘koningizning jonli ma’lumotlari asosida savdo, foyda, kam qolgan tovarlar va qarzdorlar bo‘yicha tezkor javob beraman.'}
                    </p>
                  </div>
                </div>

                {/* Quick Chips */}
                <div className="pl-9 space-y-1.5">
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wide">
                    Tezkor savollar
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {quickQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="text-left text-xs px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50 hover:border-emerald-300 transition-colors shadow-2xs cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2 ${
                    msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      msg.role === 'user'
                        ? 'bg-[#0F2442] text-white'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <UserIcon className="w-3.5 h-3.5" />
                    ) : (
                      <Bot className="w-4 h-4" />
                    )}
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-2xs ${
                      msg.role === 'user'
                        ? 'bg-[#0F2442] text-white rounded-tr-sm'
                        : 'bg-white border border-gray-200/80 text-gray-800 rounded-tl-sm'
                    }`}
                  >
                    {renderFormattedText(msg.content)}
                    {msg.role === 'assistant' && msg.engine && (
                      <div className="mt-1.5 pt-1 border-t border-gray-100 flex items-center gap-1 text-[10px] text-gray-400">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            msg.engine === 'gemini' ? 'bg-emerald-500' : 'bg-amber-400'
                          }`}
                        />
                        {msg.engine === 'gemini' ? 'Gemini AI' : 'Smart Tahlil'}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isLoading && (
              <div className="flex items-start gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white border border-gray-200/80 rounded-2xl rounded-tl-sm px-4 py-3 shadow-2xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.25s]" />
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.12s]" />
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce" />
                  </div>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 bg-white border-t border-gray-200 flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Savolingizni yozing..."
              maxLength={1000}
              disabled={isLoading}
              className="flex-1 text-sm px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Yuborish"
              className="w-9 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label="DokonPro AI Yordamchini ochish"
        className={`fixed z-30 flex items-center gap-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 bg-gradient-to-r from-[#0F2442] to-emerald-600 text-white font-semibold cursor-pointer ${
          isPosPage
            ? 'bottom-20 right-3 sm:bottom-5 sm:right-5 px-3 py-3 sm:px-4 sm:py-3'
            : 'bottom-4 right-4 sm:bottom-5 sm:right-5 px-3.5 py-3 sm:px-4 sm:py-3'
        }`}
      >
        {isOpen ? (
          <X className="w-5 h-5" />
        ) : (
          <Sparkles className="w-5 h-5 text-emerald-300" />
        )}
        <span className="hidden sm:inline text-sm">
          {isOpen ? 'Yopish' : 'AI Yordamchi'}
        </span>
      </button>
    </div>
  );
};
