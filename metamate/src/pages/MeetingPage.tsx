import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, PageSkeleton } from '../components/ui/States';

interface ChatMessage {
  id: string;
  sender: 'prospect' | 'agent' | 'system';
  text: string;
  tool?: string;
}

export default function MeetingPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user, demoMode, setDemoMode } = useAuth();

  const [roomData, setRoomData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [tourRunning, setTourRunning] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [screenshotTick, setScreenshotTick] = useState(Date.now());
  const [displayedScreenshotSrc, setDisplayedScreenshotSrc] = useState<string | null>(null);
  const [hasScreenshot, setHasScreenshot] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [handoffActive, setHandoffActive] = useState(false);
  const [humanJoined, setHumanJoined] = useState(false);
  const [assignedOwner, setAssignedOwner] = useState<{ name: string; calendar_status?: string } | null>(null);
  const [inviteLinks, setInviteLinks] = useState<{ email: string; inviteUrl: string }[]>([]);
  const [showVideo, setShowVideo] = useState(false);
  const [ending, setEnding] = useState(false);
  const [leftCall, setLeftCall] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tourProgress, setTourProgress] = useState<{ current: number; total: number } | null>(null);
  const [caption, setCaption] = useState('');
  const [needsStartGate, setNeedsStartGate] = useState(false);

  const recognitionRef = useRef<any>(null);
  const autoStartedRef = useRef(false);
  const tourCancelledRef = useRef(false);
  const saidRef = useRef<string[]>([]);
  const pendingShot = useRef<{ id: number; resolve: () => void } | null>(null);
  const activeUtterRef = useRef<SpeechSynthesisUtterance | null>(null);

  function sameLine(a: string, b: string) {
    const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const left = norm(a);
    const right = norm(b);
    if (!left || !right) return false;
    return left === right || left.includes(right) || right.includes(left);
  }

  const isTeam = !!user;
  const canControl = user?.role === 'ADMIN' || user?.role === 'SALES';

  async function loadRoom() {
    if (!roomId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/meetings/${roomId}`);
      const data = res.data?.data;
      setRoomData(data);
      const status = data?.status ?? data?.meeting?.status;
      const joined =
        !!data?.hasHumanParticipant ||
        (Array.isArray(data?.participants) && data.participants.some((p: any) => p.kind === 'HUMAN' && !p.left_at));
      if (joined) setHumanJoined(true);
      if (status === 'handoff' || joined) {
        setHandoffActive(status === 'handoff');
        setShowVideo(true);
      }
      if (data?.assignedOwner) setAssignedOwner(data.assignedOwner);
      const restored = Array.isArray(data?.chatMessages) ? data.chatMessages : [];
      setMessages((prev) => (prev.length > 0 ? prev : restored));

      if (restored.length === 0 && status !== 'ended' && !autoStartedRef.current) {
        autoStartedRef.current = true;
        setNeedsStartGate(true);
        const agentName = data?.agentDisplayName || data?.agent?.name || 'your guide';
        const productName = data?.productName || 'the product';
        void startGuidedWalkthrough(`Welcome, I'm ${agentName}. I'll walk you through ${productName}.`);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to join meeting room'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRoom();
  }, [roomId, user?.id]);

  // 1-second screenshot refresh + meeting timer
  useEffect(() => {
    if (!roomId || !roomData) return;
    const shotTimer = window.setInterval(() => {
      setScreenshotTick(Date.now());
    }, 1000);
    const clockTimer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => {
      window.clearInterval(shotTimer);
      window.clearInterval(clockTimer);
    };
  }, [roomId, !!roomData]);

  // Poll room status so Jitsi auto-opens if a teammate triggers handoff or joins remotely
  useEffect(() => {
    const currentStatus = roomData?.status ?? roomData?.meeting?.status;
    if (!roomId || !roomData || currentStatus === 'ended' || humanJoined || leftCall) return;
    const statusTimer = window.setInterval(async () => {
      try {
        const res = await api.get(`/meetings/${roomId}`);
        const d = res.data?.data;
        const nextStatus = d?.status ?? d?.meeting?.status;
        const joined =
          !!d?.hasHumanParticipant ||
          (Array.isArray(d?.participants) && d.participants.some((p: any) => p.kind === 'HUMAN' && !p.left_at));
        if (joined) setHumanJoined(true);
        if (nextStatus === 'handoff' || joined) {
          if (nextStatus === 'handoff') setHandoffActive(true);
          if (d?.assignedOwner) setAssignedOwner(d.assignedOwner);
          setShowVideo(true);
        }
        if (nextStatus === 'ended') {
          setLeftCall(true);
        }
      } catch { }
    }, 5000);
    return () => window.clearInterval(statusTimer);
  }, [roomId, roomData, humanJoined, leftCall]);

  // Preload next screenshot offscreen so the visible frame never flickers
  useEffect(() => {
    if (!roomId || !roomData) return;
    let cancelled = false;
    const nextUrl = `/api/meetings/${roomId}/screenshot?t=${screenshotTick}`;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setDisplayedScreenshotSrc(nextUrl);
      setHasScreenshot(true);
      if (pendingShot.current?.id === screenshotTick) {
        const resolve = pendingShot.current.resolve;
        pendingShot.current = null;
        resolve();
      }
    };
    img.src = nextUrl;
    return () => {
      cancelled = true;
    };
  }, [roomId, !!roomData, screenshotTick]);

  function waitForScreenshot(): Promise<void> {
    const id = Date.now();
    setScreenshotTick(id);
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (pendingShot.current?.id === id) pendingShot.current = null;
        resolve();
      }, 4000);
      pendingShot.current = {
        id,
        resolve: () => {
          window.clearTimeout(timer);
          resolve();
        },
      };
    });
  }

  function primeSpeechSynthesis(line?: string) {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();
    synth.resume();
    const utter = new SpeechSynthesisUtterance(line ?? ' ');
    utter.volume = line ? 1 : 0;
    activeUtterRef.current = utter;
    utter.onstart = () => {
      if (line) setSpeaking(true);
    };
    utter.onend = () => {
      if (activeUtterRef.current === utter) activeUtterRef.current = null;
      if (line) setSpeaking(false);
    };
    utter.onerror = () => {
      if (activeUtterRef.current === utter) activeUtterRef.current = null;
      if (line) setSpeaking(false);
    };
    synth.speak(utter);
  }

  function startDemoWithVoice() {
    primeSpeechSynthesis('Starting your live product walkthrough.');
    setNeedsStartGate(false);
    void startGuidedWalkthrough();
  }

  function speakTextAsync(text: string): Promise<void> {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return new Promise((resolve) => setTimeout(resolve, 2500));
    }
    return new Promise((resolve) => {
      const synth = window.speechSynthesis;
      const needsCancel = synth.speaking || synth.pending;
      if (needsCancel) synth.cancel();

      let done = false;
      const utter = new SpeechSynthesisUtterance(text);
      activeUtterRef.current = utter;
      const finish = () => {
        if (done) return;
        done = true;
        if (activeUtterRef.current === utter) activeUtterRef.current = null;
        setSpeaking(false);
        resolve();
      };
      utter.onstart = () => setSpeaking(true);
      utter.onend = finish;
      utter.onerror = finish;

      const startSpeak = () => {
        if (done) return;
        synth.resume();
        synth.speak(utter);
      };

      if (needsCancel) {
        window.setTimeout(startSpeak, 60);
      } else {
        startSpeak();
      }
      // Safety fallback in case browser speech engine stalls
      window.setTimeout(finish, 28000);
    });
  }

  function stopGuidedWalkthrough() {
    tourCancelledRef.current = true;
    setTourRunning(false);
    saidRef.current = [];
    setCaption('');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  async function playLine(text: string, tool?: string) {
    const line = text.trim();
    if (!line || tourCancelledRef.current) return;
    if (saidRef.current.some((prev) => sameLine(line, prev)) || sameLine(line, caption)) return;
    await waitForScreenshot();
    if (tourCancelledRef.current) return;
    if (saidRef.current.some((prev) => sameLine(line, prev))) return;
    saidRef.current = [...saidRef.current, line].slice(-8);
    setCaption(line);
    setMessages((prev) => [
      ...prev,
      { id: `cap-${Date.now()}`, sender: 'agent', text: line, tool },
    ]);
    await speakTextAsync(line);
  }

  async function startGuidedWalkthrough(welcome?: string) {
    if (!roomId || tourRunning) return;
    tourCancelledRef.current = false;
    setTourRunning(true);
    setTourProgress(null);

    try {
      setAsking(true);
      const planRes = await api.post(`/meetings/${roomId}/walkthrough/plan`);
      setAsking(false);
      if (tourCancelledRef.current) return;
      if (welcome) await playLine(welcome);
      if (tourCancelledRef.current) return;

      const plan = planRes.data?.data;
      if (plan?.demoMode) setDemoMode(true);
      const steps = Array.isArray(plan?.steps) ? plan.steps : [];
      if (steps.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: `wt-empty-${Date.now()}`,
            sender: 'system',
            text: 'No product pages were found to walk through yet.',
          },
        ]);
        return;
      }

      for (let i = 0; i < steps.length; i++) {
        if (tourCancelledRef.current) break;
        setTourProgress({ current: i + 1, total: steps.length });
        setAsking(true);
        const res = await api.post(`/meetings/${roomId}/walkthrough/step`, {
          step: steps[i],
          alreadySaid: saidRef.current,
        });
        setAsking(false);
        if (tourCancelledRef.current) break;

        const data = res.data?.data;
        if (data?.demoMode) setDemoMode(true);
        const replyText = data?.reply || '';
        const toolLabel = data?.tool ? String(data.tool) : 'tour';
        if (replyText) await playLine(replyText, `${toolLabel} (${i + 1}/${steps.length})`);
      }
    } catch (err) {
      setAsking(false);
      if (!tourCancelledRef.current) {
        setMessages((prev) => [
          ...prev,
          { id: `wte-${Date.now()}`, sender: 'system', text: extractErrorMessage(err, 'Walkthrough interrupted') },
        ]);
      }
    } finally {
      setAsking(false);
      setTourRunning(false);
      setTourProgress(null);
    }
  }

  function startVoiceInput() {
    primeSpeechSynthesis();
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        { id: String(Date.now()), sender: 'system', text: 'Voice input requires Chrome Web Speech API.' },
      ]);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (ev: any) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setQuestion(transcript);
        void sendQuestion(transcript);
      }
    };
    recognitionRef.current = rec;
    rec.start();
  }

  async function sendQuestion(overrideText?: string, silentPrompt = false) {
    const q = (overrideText ?? question).trim();
    if (!q || !roomId || asking) return;
    if (tourRunning) stopGuidedWalkthrough();
    tourCancelledRef.current = false;
    saidRef.current = [];
    setCaption('');
    if (!overrideText) setQuestion('');

    if (!silentPrompt) {
      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'prospect', text: q }]);
    }
    setAsking(true);

    try {
      const res = await api.post(`/meetings/${roomId}/ask`, { question: q });
      let data = res.data?.data;
      if (data?.demoMode) setDemoMode(true);
      if (data?.tool === 'handoff' || data?.handoff) {
        setHandoffActive(true);
        setShowVideo(true);
      }
      if (data?.assignedOwner) setAssignedOwner(data.assignedOwner);

      const steps = Array.isArray(data?.steps) ? data.steps : [];
      if (steps.length > 0) {
        for (let i = 0; i < steps.length; i++) {
          if (tourCancelledRef.current) break;
          const stepRes = await api.post(`/meetings/${roomId}/walkthrough/step`, {
            step: steps[i],
            question: q,
            alreadySaid: saidRef.current,
          });
          const stepData = stepRes.data?.data;
          if (stepData?.demoMode) setDemoMode(true);
          if (steps[i]?.narrate !== false && stepData?.reply) await playLine(stepData.reply, stepData.tool);
        }
        return;
      }

      for (let i = 0; i < 8; i++) {
        if (tourCancelledRef.current) break;
        if (data?.tool === 'handoff' || data?.handoff) setHandoffActive(true);
        if (data?.reply) await playLine(data.reply, data.tool);
        if (!data?.continue) break;
        const next = await api.post(`/meetings/${roomId}/ask`, { question: q, prior: data.prior || '' });
        data = next.data?.data;
        if (data?.demoMode) setDemoMode(true);
        if (data?.assignedOwner) setAssignedOwner(data.assignedOwner);
      }
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to process question');
      setMessages((prev) => [...prev, { id: `e-${Date.now()}`, sender: 'system', text: msg }]);
    } finally {
      setAsking(false);
    }
  }

  async function triggerHandoff() {
    if (!roomId) return;
    setError('');
    try {
      const res = await api.post(`/meetings/${roomId}/handoff`, { reason: 'Requested from live room' });
      const owner = res.data?.data?.assignedOwner;
      const invites = Array.isArray(res.data?.data?.invites) ? res.data.data.invites : [];
      if (owner) setAssignedOwner(owner);
      if (invites.length > 0) setInviteLinks(invites);
      setHandoffActive(true);
      setShowVideo(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `h-${Date.now()}`,
          sender: 'system',
          text: owner
            ? `Calendar checked — assigned ${owner.name} (${owner.calendar_status ?? 'available'}) and opened the video call.`
            : 'Handoff invitations sent to available teammates and video call opened.',
        },
      ]);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to send handoff invite'));
    }
  }

  async function endMeeting() {
    if (!roomId || ending) return;
    if (tourRunning) stopGuidedWalkthrough();
    setEnding(true);
    try {
      const res = await api.post(`/meetings/${roomId}/end`);
      const mId = res.data?.data?.meetingId;
      navigate(`/reports/${mId ?? roomId}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to end meeting'));
      setEnding(false);
    }
  }

  async function leaveMeeting() {
    if (!roomId || ending) return;
    if (tourRunning) stopGuidedWalkthrough();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setEnding(true);
    setError('');
    try {
      await api.post(`/meetings/${roomId}/leave`);
      setLeftCall(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to leave meeting'));
      setEnding(false);
    }
  }

  function copyRoomLink() {
    void navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-6xl mx-auto">
        <PageSkeleton rows={3} />
      </div>
    );
  }

  if (error && !roomData) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 max-w-xl mx-auto flex items-center justify-center">
        <ErrorState message={error} onRetry={loadRoom} />
      </div>
    );
  }

  if (leftCall) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto text-lg font-bold">
            ✓
          </div>
          <h1 className="text-xl font-bold text-slate-900">Call ended</h1>
          <p className="text-sm text-slate-600">
            Thank you for joining the MetaMate walkthrough. A summary report has been sent to your email.
          </p>
          <Link
            to="/request"
            className="inline-block bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
          >
            Request another demo
          </Link>
        </div>
      </div>
    );
  }

  const status = roomData?.status ?? roomData?.meeting?.status ?? 'live';
  const agentName = roomData?.agentDisplayName ?? roomData?.agent?.name ?? 'MetaMate Agent';
  const jitsiUrl = roomData?.jitsiUrl ?? `https://meet.element.io/metamate-${roomId}`;
  const jitsiDisplayName = encodeURIComponent(user?.name ?? 'Guest');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Topbar */}
      <header className="h-14 bg-white border-b border-slate-200 px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold">M</span>
            <span>{agentName}</span>
          </div>
          <StatusBadge status={handoffActive ? 'handoff' : status} />
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            {mm}:{ss}
          </span>
          {demoMode && (
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
              DEMO MODE
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVideo((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${showVideo
              ? 'bg-blue-50 border-blue-300 text-blue-700'
              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
          >
            {showVideo ? 'Hide video' : 'Video call'}
          </button>
          {isTeam && (
            <Link to="/requests" className="text-xs text-slate-600 hover:text-slate-900 px-2 py-1">
              Dashboard
            </Link>
          )}
          {!canControl && status !== 'ended' && (
            <>
              {!handoffActive && !humanJoined && (
                <button
                  type="button"
                  onClick={() => void sendQuestion("I'd like to speak with a teammate")}
                  disabled={asking}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 disabled:opacity-50"
                >
                  Request teammate
                </button>
              )}
              <button
                type="button"
                onClick={() => void leaveMeeting()}
                disabled={ending}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {ending ? 'Leaving...' : 'Leave / End call'}
              </button>
            </>
          )}
          {canControl && status !== 'ended' && (
            <>
              {!handoffActive && !humanJoined && (
                <button
                  onClick={triggerHandoff}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100"
                >
                  Bring in teammate
                </button>
              )}
              <button
                onClick={endMeeting}
                disabled={ending}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {ending ? 'Ending...' : 'End meeting'}
              </button>
            </>
          )}
        </div>
      </header>

      {error && roomData && (
        <div className="bg-red-50 border-b border-red-200 px-5 py-2 flex items-center justify-between text-xs text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="font-medium underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Handoff Banner */}
      {handoffActive && (
        <div className="bg-amber-50 border-b border-amber-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
          <div className="space-y-1">
            <span>
              {humanJoined
                ? 'A teammate has joined the call.'
                : assignedOwner
                  ? `Calendar checked — Assigned owner: ${assignedOwner.name} (${assignedOwner.calendar_status ?? 'available'}). Join the video call or share this room link:`
                  : 'A teammate has been invited to join this room. Join the video call or share this room link:'}
            </span>
            {canControl && inviteLinks.length > 0 && (
              <div className="text-xs text-amber-800 flex flex-wrap gap-2">
                {inviteLinks.map((inv, idx) => (
                  <a key={idx} href={inv.inviteUrl} target="_blank" rel="noreferrer" className="underline font-medium">
                    Open invite for {inv.email} ↗
                  </a>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={copyRoomLink}
            className="px-3 py-1 rounded bg-white border border-amber-300 text-xs font-medium hover:bg-amber-100"
          >
            {copied ? 'Copied!' : 'Copy room link'}
          </button>
        </div>
      )}

      {/* Clean Non-Overlapping Meeting Room: Optional Video Call | Live Product Walkthrough | AI Guide & Chat */}
      <div className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-w-[1440px] w-full mx-auto">
        {showVideo && (
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg shadow-sm flex flex-col overflow-hidden min-h-[520px]">
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Video Call</h2>
              <a href={jitsiUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                Open tab ↗
              </a>
            </div>
            <iframe
              src={`${jitsiUrl}#config.prejoinPageEnabled=false&userInfo.displayName="${jitsiDisplayName}"`}
              title="Video Call"
              allow="camera; microphone; fullscreen; display-capture"
              className="flex-1 w-full min-h-[460px] border-0 bg-slate-900"
            />
          </section>
        )}

        {/* Live Product View */}
        <section
          className={`${showVideo ? 'lg:col-span-4' : 'lg:col-span-8'
            } bg-white border border-slate-200 rounded-lg shadow-sm flex flex-col overflow-hidden min-h-[520px]`}
        >
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Live Product Walkthrough</h2>
            <span className="text-xs text-emerald-600 font-medium">● Live</span>
          </div>
          <div className="flex-1 bg-slate-900 flex items-center justify-center p-2 relative overflow-hidden">
            {displayedScreenshotSrc && (
              <img
                src={displayedScreenshotSrc}
                alt="Live product view"
                className="max-w-full max-h-full rounded border border-slate-700 object-contain block"
              />
            )}
            {caption && (
              <div className="absolute inset-x-4 bottom-4 flex justify-center pointer-events-none">
                <p className="max-w-3xl rounded-md bg-black/75 px-4 py-2 text-center text-sm leading-snug text-white">
                  {caption}
                </p>
              </div>
            )}
            {!hasScreenshot && (
              <div className="text-center p-6 space-y-2">
                <p className="text-sm text-slate-300 font-medium">Preparing live product view...</p>
                <p className="text-xs text-slate-400">
                  MetaMate is loading the product so you can see the walkthrough here.
                </p>
              </div>
            )}
            {needsStartGate && status !== 'ended' && (
              <div className="absolute inset-0 bg-slate-900/75 backdrop-blur-[2px] flex items-center justify-center p-6 z-10">
                <div className="bg-white border border-slate-200 rounded-lg shadow-md max-w-sm w-full p-6 text-center space-y-4">
                  <div className="w-11 h-11 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto font-bold">
                    ▶
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900">Ready for your live walkthrough</h3>
                    <p className="text-xs text-slate-600">
                      Click below to enable AI voice narration and begin the guided tour of {agentName}.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={startDemoWithVoice}
                      className="w-full bg-blue-600 text-white py-2.5 px-4 rounded-lg text-sm font-medium hover:bg-blue-700 transition"
                    >
                      Start Demo with Voice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        primeSpeechSynthesis();
                        setNeedsStartGate(false);
                      }}
                      className="w-full py-2 px-4 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Skip tour & ask questions directly
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: AI Guide, Optional Video & Chat */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg shadow-sm flex flex-col overflow-hidden min-h-[520px]">
          {/* Avatar Panel */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center bg-blue-100 border border-blue-200 ${speaking ? 'animate-pulse ring-2 ring-blue-400' : ''}`}>
                <svg viewBox="0 0 36 36" className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="18" cy="14" r="6" />
                  <path d="M8 29c2-5 18-5 20 0" strokeLinecap="round" />
                  {speaking && <circle cx="18" cy="18" r="16" strokeDasharray="4 4" className="opacity-50" />}
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">{agentName}</p>
                <p className="text-xs text-slate-500">
                  {tourRunning && tourProgress
                    ? `Tour step ${tourProgress.current}/${tourProgress.total}...`
                    : speaking
                      ? 'Speaking...'
                      : asking
                        ? 'Thinking...'
                        : 'Ready'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {tourRunning ? (
                <button
                  type="button"
                  onClick={stopGuidedWalkthrough}
                  className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-300 text-amber-800 text-xs font-medium hover:bg-amber-100"
                >
                  Stop tour
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    primeSpeechSynthesis();
                    setNeedsStartGate(false);
                    void startGuidedWalkthrough();
                  }}
                  disabled={asking || status === 'ended'}
                  className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-100 disabled:opacity-50"
                >
                  Guided tour
                </button>
              )}
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceEnabled}
                  onChange={(e) => setVoiceEnabled(e.target.checked)}
                />
                Voice out
              </label>
            </div>
          </div>

          {/* Chat Feed */}
          <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[420px]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-lg text-sm ${m.sender === 'prospect'
                  ? 'bg-blue-600 text-white ml-8'
                  : m.sender === 'system'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200 text-xs'
                    : 'bg-slate-100 text-slate-800 mr-8'
                  }`}
              >
                {m.tool && m.sender === 'agent' && (
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                    {m.tool}
                  </span>
                )}
                {m.text}
              </div>
            ))}
          </div>

          {/* Input + Voice Controls */}
          <div className="p-3 border-t border-slate-200 flex gap-2">
            <button
              type="button"
              onClick={startVoiceInput}
              disabled={listening || asking}
              title="Speak question (Chrome)"
              className={`px-3 py-2 rounded-lg border text-xs font-medium transition ${listening
                ? 'bg-red-50 border-red-300 text-red-700 animate-pulse'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
            >
              {listening ? 'Listening...' : 'Mic'}
            </button>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  primeSpeechSynthesis();
                  void sendQuestion();
                }
              }}
              placeholder="Ask about a feature..."
              className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => {
                primeSpeechSynthesis();
                void sendQuestion();
              }}
              disabled={asking || !question.trim()}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {asking ? '...' : 'Ask'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
