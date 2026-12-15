import React, { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../auth/fetchInterceptor';
import {
  Bot,
  X,
  Send,
  Sparkles,
  Trash2,
  ArrowRight,
  Loader2,
  Minimize2,
  Settings,
  Check,
  AlertCircle,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { ActiveTab } from '../types';
import { TAB_TITLES } from '../utils/navigation';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

interface ChatMetric {
  label: string;
  value: string;
}

interface ChatAction {
  label: string;
  tab: ActiveTab;
}

interface ChatExport {
  label: string;
  url: string;
  filename: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metrics?: ChatMetric[];
  actions?: ChatAction[];
  exports?: ChatExport[];
  source?: string;
  timestamp: string;
}

interface AiConfigState {
  provider: 'gemini' | 'ollama';
  hasGeminiKey: boolean;
  geminiKeyMasked: string;
  ollamaUrl: string;
  ollamaModel: string;
  geminiModel: string;
  canEdit: boolean;
}

interface WebsiteChatboxProps {
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
}

const QUICK_PROMPTS = [
  'Phân tích tổng quan website này',
  'Tình hình hợp đồng sắp hết hạn',
  'Thống kê nhân sự & phòng ban',
  'Phân tích trang đang mở',
];

function renderFormattedLine(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1 py-0.5 rounded bg-slate-200/70 text-slate-800 text-[11px] font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

function MessageContent({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1 text-[13px] leading-relaxed text-slate-700">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={`sp-${i}`} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={`li-${i}`} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>{renderFormattedLine(trimmed.slice(2), `li-${i}`)}</span>
            </div>
          );
        }
        return <p key={`p-${i}`}>{renderFormattedLine(trimmed, `p-${i}`)}</p>;
      })}
    </div>
  );
}

export const WebsiteChatbox: React.FC<WebsiteChatboxProps> = ({ activeTab, onNavigate }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [aiConfig, setAiConfig] = useState<AiConfigState | null>(null);
  const [providerInput, setProviderInput] = useState<'gemini' | 'ollama'>('gemini');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [ollamaUrlInput, setOllamaUrlInput] = useState('http://localhost:11434');
  const [ollamaModelInput, setOllamaModelInput] = useState('qwen2.5:7b');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configNotice, setConfigNotice] = useState('');
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Xin chào! Tôi là **Trợ lý AI Phân tích Website VietSun HRM**.\n- Tôi có thể tra cứu trực tiếp dữ liệu PostgreSQL (nhân viên theo MSNV/tên, phòng ban, hợp đồng, nghỉ việc, đồng phục) và phân tích tình trạng website.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadConfig = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/assistant/config`);
      const json = await res.json();
      if (res.ok && json.success && json.config) {
        setAiConfig(json.config);
        setProviderInput(json.config.provider || 'gemini');
        setOllamaUrlInput(json.config.ollamaUrl || 'http://localhost:11434');
        setOllamaModelInput(json.config.ollamaModel || 'qwen2.5:7b');
      }
    } catch {
      // ignore initial config fetch error
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadConfig();
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      if (!showSettings) {
        setTimeout(() => inputRef.current?.focus(), 80);
      }
    }
  }, [isOpen, showSettings]);

  useEffect(() => {
    if (isOpen && !showSettings) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, showSettings]);

  const currentTabTitle = (TAB_TITLES[activeTab] || activeTab).replace(' - VietSun HRM', '');

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigNotice('');
    try {
      const payload: Record<string, string> = {
        provider: providerInput,
        ollamaUrl: ollamaUrlInput.trim(),
        ollamaModel: ollamaModelInput.trim(),
      };
      if (geminiKeyInput.trim()) {
        payload.geminiApiKey = geminiKeyInput.trim();
      }
      const res = await apiFetch(`${API_BASE}/assistant/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Không thể lưu cấu hình AI.');
      }
      setGeminiKeyInput('');
      setConfigNotice('Đã lưu cấu hình AI thành công!');
      await loadConfig();
      setTimeout(() => {
        setShowSettings(false);
        setConfigNotice('');
      }, 900);
    } catch (err) {
      setConfigNotice(err instanceof Error ? err.message : 'Lỗi lưu cấu hình.');
    } finally {
      setSavingConfig(false);
    }
  };

  useEffect(() => {
    if (!isLoading) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isLoading]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const res = await apiFetch(`${API_BASE}/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          activeTab,
          previousInteractionId: interactionId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Lỗi máy chủ (HTTP ${res.status})`);
      }

      if (json.interactionId) {
        setInteractionId(json.interactionId);
      }

      const botMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: json.reply || 'Đã hoàn tất phân tích.',
        metrics: Array.isArray(json.metrics) ? json.metrics : undefined,
        actions: Array.isArray(json.actions) ? json.actions : undefined,
        exports: Array.isArray(json.exports) ? json.exports : undefined,
        source: json.source,
        timestamp: json.timestamp || new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const errMsg = isAbort
        ? 'Đã dừng hoặc quá thời gian chờ phản hồi (35s).'
        : err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ AI.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: `**Thông báo:** ${errMsg}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      clearTimeout(timeoutId);
      abortControllerRef.current = null;
      setIsLoading(false);
    }
  };

  const handleCancelRequest = () => {
    abortControllerRef.current?.abort();
  };

  const handleDownloadExcel = async (exp: ChatExport) => {
    if (downloadingUrl) return;
    setDownloadingUrl(exp.url);
    try {
      const fullUrl = exp.url.startsWith('/api') ? exp.url : `${API_BASE}${exp.url}`;
      const res = await apiFetch(fullUrl);
      if (!res.ok) {
        throw new Error(`Không thể tải file Excel (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = exp.filename || 'bao-cao-hrm.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải file Excel.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_dl_${Date.now()}`,
          role: 'assistant',
          content: `**Lỗi xuất Excel:** ${msg}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setDownloadingUrl(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleReset = () => {
    setInteractionId(null);
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        content: 'Đã làm mới cuộc trò chuyện. Bạn muốn phân tích thông tin gì trên website?',
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const isAiReady =
    aiConfig?.provider === 'ollama'
      ? Boolean(aiConfig.ollamaUrl)
      : Boolean(aiConfig?.hasGeminiKey);

  const aiBadgeText =
    aiConfig?.provider === 'ollama'
      ? `Ollama`
      : aiConfig?.hasGeminiKey
        ? 'Gemini AI'
        : 'Chưa gắn Key';

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3 print:hidden">
      {isOpen && (
        <div className="w-[calc(100vw-2rem)] sm:w-[420px] h-[570px] max-h-[84vh] bg-white rounded-2xl shadow-2xl border border-slate-200/90 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-semibold text-sm truncate">Trợ lý AI Website</h3>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                      isAiReady
                        ? 'bg-emerald-400/25 text-emerald-50'
                        : 'bg-amber-400/30 text-amber-100'
                    }`}
                  >
                    {aiBadgeText}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100 truncate">
                  Đang xem: {currentTabTitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSettings((prev) => !prev)}
                title="Cấu hình AI (Gemini / Ollama)"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showSettings ? 'bg-white/25 text-white' : 'hover:bg-white/15 text-emerald-50'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                title="Làm mới hội thoại"
                className="p-1.5 rounded-lg hover:bg-white/15 text-emerald-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Thu gọn"
                className="p-1.5 rounded-lg hover:bg-white/15 text-emerald-50 transition-colors cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Đóng"
                className="p-1.5 rounded-lg hover:bg-white/15 text-emerald-50 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showSettings ? (
            <form onSubmit={handleSaveConfig} className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
              <div>
                <h4 className="text-sm font-semibold text-slate-800">Cấu hình AI Phân tích</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chọn Gemini API (Cloud) hoặc Ollama (AI chạy nội bộ trên mạng LAN).
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProviderInput('gemini')}
                  className={`py-2 px-3 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                    providerInput === 'gemini'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Google Gemini AI
                </button>
                <button
                  type="button"
                  onClick={() => setProviderInput('ollama')}
                  className={`py-2 px-3 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                    providerInput === 'ollama'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Ollama (LAN Nội bộ)
                </button>
              </div>

              {providerInput === 'gemini' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Gemini API Key {aiConfig?.hasGeminiKey && `(Hiện tại: ${aiConfig.geminiKeyMasked})`}
                  </label>
                  <input
                    type="password"
                    value={geminiKeyInput}
                    onChange={(e) => setGeminiKeyInput(e.target.value)}
                    placeholder={
                      aiConfig?.hasGeminiKey
                        ? 'Nhập key mới nếu muốn thay đổi...'
                        : 'Dán Gemini API Key (AIza...)'
                    }
                    className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500">
                    Model sử dụng: <code className="bg-slate-200 px-1 rounded">gemini-3.5-flash-lite</code> (tốc độ cao) với Function Calling đọc trực tiếp PostgreSQL.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Ollama Server URL (LAN)
                    </label>
                    <input
                      type="text"
                      value={ollamaUrlInput}
                      onChange={(e) => setOllamaUrlInput(e.target.value)}
                      placeholder="http://192.168.1.x:11434"
                      className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên Model Ollama
                    </label>
                    <input
                      type="text"
                      value={ollamaModelInput}
                      onChange={(e) => setOllamaModelInput(e.target.value)}
                      placeholder="qwen2.5:7b"
                      className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {configNotice && (
                <div className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{configNotice}</span>
                </div>
              )}

              {aiConfig && !aiConfig.canEdit && (
                <div className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Chỉ tài khoản Admin có quyền cài đặt mới được lưu cấu hình AI.</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={savingConfig || (aiConfig ? !aiConfig.canEdit : false)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  {savingConfig ? 'Đang lưu...' : 'Lưu cấu hình'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Quick prompts bar */}
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200/80 flex gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isLoading}
                    onClick={() => void sendMessage(prompt)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50/60 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-emerald-500" />
                    {prompt}
                  </button>
                ))}
              </div>

              {!isAiReady && aiConfig && (
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center justify-between hover:bg-amber-100/70 transition-colors cursor-pointer text-left shrink-0"
                >
                  <span>Chưa cấu hình AI Key. Bấm vào đây để nhập Gemini Key hoặc Ollama.</span>
                  <Settings className="w-3.5 h-3.5 shrink-0 ml-2" />
                </button>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/40">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                        msg.role === 'user'
                          ? 'bg-emerald-600 text-white rounded-br-sm text-[13px]'
                          : 'bg-white border border-slate-200/90 shadow-xs rounded-bl-sm'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : (
                        <>
                          <MessageContent content={msg.content} />

                          {msg.metrics && msg.metrics.length > 0 && (
                            <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                              {msg.metrics.map((m, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg bg-slate-50 border border-slate-200/80 px-2 py-1.5"
                                >
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {m.label}
                                  </div>
                                  <div className="text-xs font-bold text-slate-800 truncate">
                                    {m.value}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {msg.exports && msg.exports.length > 0 && (
                            <div className="mt-2.5 flex flex-col gap-1.5">
                              {msg.exports.map((exp, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={downloadingUrl === exp.url}
                                  onClick={() => void handleDownloadExcel(exp)}
                                  className="inline-flex items-center justify-between gap-2 text-xs font-semibold px-3 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
                                >
                                  <span className="inline-flex items-center gap-1.5 truncate">
                                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                                    <span className="truncate">{exp.label}</span>
                                  </span>
                                  {downloadingUrl === exp.url ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </button>
                              ))}
                            </div>
                          )}

                          {msg.actions && msg.actions.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                              {msg.actions.map((act, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => onNavigate(act.tab)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                                >
                                  {act.label}
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex justify-start">
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-600 shadow-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                      <span>AI đang phân tích... {elapsedSec > 0 ? `(${elapsedSec}s)` : ''}</span>
                      <button
                        type="button"
                        onClick={handleCancelRequest}
                        className="ml-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        Dừng
                      </button>
                    </div>
                  </div>
                )}
                <div ref={listEndRef} />
              </div>

              {/* Input */}
              <form
                onSubmit={handleSubmit}
                className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Hỏi bất kỳ điều gì về nhân sự, website..."
                  disabled={isLoading}
                  className="flex-1 text-[13px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isLoading}
                  className="h-9 w-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Gửi câu hỏi"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="group flex items-center gap-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white px-4 py-3 shadow-lg hover:shadow-xl transition-all duration-200 cursor-pointer"
        title="Trợ lý AI phân tích website"
      >
        <div className="relative flex items-center justify-center">
          {isOpen ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
          {!isOpen && (
            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-emerald-600 animate-pulse" />
          )}
        </div>
        <span className="text-sm font-semibold hidden sm:inline">
          {isOpen ? 'Đóng trợ lý' : 'Trợ lý AI'}
        </span>
      </button>
    </div>
  );
};
