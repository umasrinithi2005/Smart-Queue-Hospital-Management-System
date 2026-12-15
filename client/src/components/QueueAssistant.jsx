import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { sendQueueAgentMessage } from '../services/queueAgent';
import { formatDisplayDate } from '../utils/dateUtils';
import { getInitials } from '../utils/getInitials';

const QUICK_CHIPS = [
  'Book a token',
  'My token status',
  'Which department for fever?',
];

const INITIAL_ASSISTANT_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Vanakkam! I am your SmartQueue AI Booking Assistant. Ask me in English or Tanglish to check departments, doctors, available dates, queue status, or book a token.',
};

const INLINE_MARKDOWN_REGEX =
  /\*\*([^*\n]+?)\*\*|\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*/g;

const MARKDOWN_TABLE_SEPARATOR_REGEX =
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/;
const MARKDOWN_HR_REGEX = /^\s*[-*_]{3,}\s*$/;

function cleanMarkdownArtifacts(text) {
  return String(text || '')
    .replace(/\*\*/g, '')
    .replace(/\s*---+\s*/g, ' ')
    .replace(/\|/g, ' ');
}

function sanitizeLineForUi(rawLine) {
  let line = String(rawLine || '').replace(/^\s*#{1,6}\s+/, '');
  line = line.replace(/^\s*[-*•]\s+/, '');

  // If the model accidentally emitted a markdown table row with pipes, format cells cleanly.
  if (line.includes('|')) {
    const cells = line
      .split('|')
      .map((cell) => cell.trim())
      .filter(Boolean);
    line = cells.join(' · ');
  }

  return line.replace(/\s*---+\s*/g, ' ').trimEnd();
}

function renderInlineMarkdown(line, lineKey) {
  if (!line) return null;

  const nodes = [];
  let lastIndex = 0;
  INLINE_MARKDOWN_REGEX.lastIndex = 0;

  let match;
  while ((match = INLINE_MARKDOWN_REGEX.exec(line)) !== null) {
    const [fullMatch, boldText, italicText] = match;
    const matchIndex = match.index;

    // Avoid treating the second asterisk of an unclosed "**text*" as italic.
    if (italicText && matchIndex > 0 && line[matchIndex - 1] === '*') {
      continue;
    }

    if (matchIndex > lastIndex) {
      nodes.push(cleanMarkdownArtifacts(line.slice(lastIndex, matchIndex)));
    }

    if (boldText !== undefined) {
      nodes.push(
        <strong key={`${lineKey}-b-${matchIndex}`} className="font-semibold">
          {cleanMarkdownArtifacts(boldText)}
        </strong>
      );
    } else if (italicText !== undefined) {
      nodes.push(
        <em key={`${lineKey}-i-${matchIndex}`} className="italic">
          {cleanMarkdownArtifacts(italicText)}
        </em>
      );
    } else {
      nodes.push(cleanMarkdownArtifacts(fullMatch));
    }

    lastIndex = matchIndex + fullMatch.length;
  }

  if (lastIndex < line.length) {
    nodes.push(cleanMarkdownArtifacts(line.slice(lastIndex)));
  }

  return nodes;
}

function renderFormattedAssistantMessage(text) {
  if (!text) return null;

  const cleanedLines = String(text)
    .split(/\r?\n/)
    .filter(
      (line) =>
        !MARKDOWN_TABLE_SEPARATOR_REGEX.test(line) &&
        !MARKDOWN_HR_REGEX.test(line)
    )
    .map(sanitizeLineForUi);

  while (cleanedLines.length > 0 && cleanedLines[0] === '') {
    cleanedLines.shift();
  }
  while (cleanedLines.length > 0 && cleanedLines[cleanedLines.length - 1] === '') {
    cleanedLines.pop();
  }

  return cleanedLines.map((line, index) => (
    <span key={`line-${index}`}>
      {index > 0 && <br />}
      {renderInlineMarkdown(line, `line-${index}`)}
    </span>
  ));
}

function formatShortChipDate(dateStr, fallbackDisplayDate) {
  const ymd = String(dateStr || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return String(fallbackDisplayDate || ymd).replace(/,\s*\d{4}$/, '');
}

function formatDoctorChoiceLabel(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'Doctor';
  return /^dr\.?\s/i.test(cleaned) ? cleaned : `Dr. ${cleaned}`;
}

function getTokenStatusBadgeClasses(status) {
  switch (status) {
    case 'In Progress':
      return 'bg-primary-container text-on-primary-container';
    case 'Waiting':
      return 'bg-warning-container text-on-warning-container';
    case 'Upcoming':
      return 'bg-secondary-container text-on-secondary-container';
    case 'Completed':
      return 'bg-success-container text-on-success-container';
    case 'Cancelled':
      return 'bg-error-container text-on-error-container';
    default:
      return 'bg-surface-container text-on-surface-variant';
  }
}

/**
 * Floating AI Booking Assistant chat button & panel for the Patient Home page.
 * Keeps chat history strictly in component state and requires Confirm button tap for mutations.
 */
export default function QueueAssistant({ onQueueChanged }) {
  const { supabaseSession, supabaseConfig } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([INITIAL_ASSISTANT_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [selectionContext, setSelectionContext] = useState(null);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const rafId = requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, messages, sending, pendingConfirmation]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  const submitConversation = async ({
    userText,
    confirmed = false,
    pendingAction = null,
    tappedAction = null,
    nextSelectionContext,
  }) => {
    const trimmed = String(userText || '').trim();
    if (!trimmed || sending) return;

    setChatError('');

    const activeContext =
      nextSelectionContext !== undefined ? nextSelectionContext : selectionContext;

    const userMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInputText('');

    // Clear stale unconfirmed prompt if user sends a fresh text instead of tapping Confirm
    if (!confirmed && pendingConfirmation) {
      setPendingConfirmation(null);
    }

    setSending(true);
    try {
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendQueueAgentMessage({
        messages: apiMessages,
        supabaseSession,
        supabaseConfig,
        confirmed: Boolean(confirmed),
        pendingAction: confirmed ? pendingAction : null,
        tappedAction: tappedAction || null,
        selectionContext: activeContext || null,
      });

      const returnedUiCards = Array.isArray(res.uiCards) ? res.uiCards : [];
      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: res.reply || 'Done.',
        uiCards: returnedUiCards,
        bookedToken: res.bookedToken || null,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setPendingConfirmation(res.pendingConfirmation || null);

      const datesCard = returnedUiCards.find((c) => c?.type === 'dates');
      const doctorsCard = returnedUiCards.find((c) => c?.type === 'doctors');
      if (datesCard?.doctor_id) {
        setSelectionContext({
          doctor_id: datesCard.doctor_id,
          doctor_name: datesCard.doctor_name || '',
          department: datesCard.department || activeContext?.department || '',
          date: null,
          displayDate: null,
        });
      } else if (doctorsCard) {
        setSelectionContext({
          doctor_id: '',
          doctor_name: '',
          department: doctorsCard.department || '',
          date: null,
          displayDate: null,
        });
      }

      if (res.bookedToken || res.cancelledTokenId) {
        setPendingConfirmation(null);
        setSelectionContext(null);
        if (typeof onQueueChanged === 'function') {
          onQueueChanged();
        }
      }
    } catch (err) {
      console.error('[QueueAssistant] Failure:', err);
      setChatError(err.message || 'Booking Assistant request failed.');
    } finally {
      setSending(false);
    }
  };

  const handleSelectDoctor = (doctor, cardDepartment) => {
    if (!doctor?.doctor_id || sending) return;
    const doctorLabel = formatDoctorChoiceLabel(doctor.name);
    const department = cardDepartment || doctor.department || '';
    const nextCtx = {
      doctor_id: doctor.doctor_id,
      doctor_name: doctor.name,
      department,
      date: null,
      displayDate: null,
    };
    setSelectionContext(nextCtx);
    submitConversation({
      userText: `I choose ${doctorLabel}`,
      tappedAction: {
        type: 'select_doctor',
        doctor_id: doctor.doctor_id,
        doctor_name: doctor.name,
        department,
      },
      nextSelectionContext: nextCtx,
    });
  };

  const handleSelectDate = (dateItem, card) => {
    if (!dateItem?.date || sending) return;
    const doctorId = card?.doctor_id || selectionContext?.doctor_id || '';
    const doctorName = card?.doctor_name || selectionContext?.doctor_name || '';
    const department = card?.department || selectionContext?.department || '';
    const shortLabel = formatShortChipDate(dateItem.date, dateItem.displayDate);

    const nextCtx = {
      doctor_id: doctorId,
      doctor_name: doctorName,
      department,
      date: dateItem.date,
      displayDate: dateItem.displayDate || shortLabel,
    };
    setSelectionContext(nextCtx);
    submitConversation({
      userText: `Book ${shortLabel}`,
      tappedAction: {
        type: 'select_date',
        doctor_id: doctorId,
        doctor_name: doctorName,
        date: dateItem.date,
        displayDate: dateItem.displayDate || shortLabel,
      },
      nextSelectionContext: nextCtx,
    });
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitConversation({ userText: inputText, confirmed: false });
  };

  const handleConfirmPending = () => {
    if (!pendingConfirmation || sending) return;
    const isCancel = pendingConfirmation.action === 'cancel_token';
    submitConversation({
      userText: isCancel ? 'Confirmed cancellation' : 'Confirmed booking',
      confirmed: true,
      pendingAction: pendingConfirmation,
    });
  };

  const handleCancelPending = () => {
    if (!pendingConfirmation || sending) return;
    setPendingConfirmation(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `assistant-cancelled-${Date.now()}`,
        role: 'assistant',
        content: 'Okay, I cancelled that action. Let me know if you want to choose another option.',
      },
    ]);
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-gutter-sm">
      {/* Chat Panel */}
      {isOpen && (
        <section
          aria-label="AI Booking Assistant"
          className="w-[calc(100vw-2rem)] sm:w-[390px] max-w-[390px] max-h-[78vh] bg-surface-container-lowest border border-outline-variant rounded-lg shadow-xl flex flex-col overflow-hidden"
        >
          {/* Teal Header */}
          <header className="bg-primary text-on-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-on-primary/15">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  smart_toy
                </span>
              </span>
              <div className="flex flex-col">
                <h2 className="font-title text-title-md leading-tight">
                  AI Booking Assistant
                </h2>
                <span className="font-body text-label-sm text-on-primary/85">
                  English &amp; Tanglish support
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close AI Booking Assistant"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-on-primary/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          {/* Message Bubbles */}
          <div className="flex-1 overflow-y-auto p-gutter-md flex flex-col gap-gutter-sm bg-surface">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-gutter-xs ${
                    isUser ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-lg px-gutter-md py-gutter-sm text-body-md whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-primary text-on-primary rounded-br-none'
                        : 'bg-surface-container-lowest text-on-surface border border-outline-variant rounded-bl-none shadow-sm'
                    }`}
                  >
                    {isUser
                      ? msg.content
                      : renderFormattedAssistantMessage(msg.content)}
                  </div>

                  {/* Structured UI Cards (doctors, dates, tokens) */}
                  {!isUser &&
                    Array.isArray(msg.uiCards) &&
                    msg.uiCards.length > 0 && (
                      <div className="w-full flex flex-col gap-2 min-w-0">
                        {msg.uiCards.map((card, cardIdx) => {
                          if (
                            card?.type === 'doctors' &&
                            Array.isArray(card.doctors) &&
                            card.doctors.length > 0
                          ) {
                            return (
                              <div
                                key={`${msg.id}-doctors-${cardIdx}`}
                                className="w-full flex flex-col gap-2 min-w-0"
                              >
                                {card.doctors.map((doc) => (
                                  <div
                                    key={doc.doctor_id || doc.name}
                                    className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant p-3 shadow-sm flex flex-col gap-2.5 min-w-0"
                                  >
                                    <div className="flex items-start gap-2.5 min-w-0">
                                      <span
                                        aria-hidden="true"
                                        className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container font-label font-semibold text-label-md flex items-center justify-center shrink-0"
                                      >
                                        {getInitials(doc.name)}
                                      </span>
                                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                                        <p className="font-title text-label-lg text-on-surface break-words leading-snug">
                                          {doc.name}
                                        </p>
                                        <p className="font-body text-label-md text-on-surface-variant break-words">
                                          {doc.qualification || 'General'}
                                        </p>
                                        <p className="font-body text-label-sm text-primary break-words mt-0.5">
                                          {doc.timings || 'Not set'}
                                        </p>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={sending}
                                      onClick={() =>
                                        handleSelectDoctor(doc, card.department)
                                      }
                                      className="w-full min-h-[40px] px-3 py-2 rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-50"
                                    >
                                      Select
                                    </button>
                                  </div>
                                ))}
                              </div>
                            );
                          }

                          if (
                            card?.type === 'dates' &&
                            Array.isArray(card.dates) &&
                            card.dates.length > 0
                          ) {
                            return (
                              <div
                                key={`${msg.id}-dates-${cardIdx}`}
                                className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant p-3 shadow-sm flex flex-col gap-2 min-w-0"
                              >
                                {card.doctor_name && (
                                  <span className="font-label text-label-sm text-on-surface-variant break-words">
                                    Available dates for {card.doctor_name}
                                  </span>
                                )}
                                <div className="flex flex-wrap gap-2">
                                  {card.dates.map((dateItem) => {
                                    const shortDate = formatShortChipDate(
                                      dateItem.date,
                                      dateItem.displayDate
                                    );
                                    const bookedCount = Number(
                                      dateItem.bookedCount || 0
                                    );
                                    return (
                                      <button
                                        key={dateItem.date}
                                        type="button"
                                        disabled={sending}
                                        onClick={() =>
                                          handleSelectDate(dateItem, card)
                                        }
                                        className="min-h-[40px] px-3 py-2 rounded-full bg-surface-container-lowest border border-primary/40 text-on-surface font-label text-label-sm hover:bg-primary-container/25 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors inline-flex items-center gap-1.5 text-left max-w-full break-words disabled:opacity-50"
                                      >
                                        <span className="font-semibold text-primary">
                                          {shortDate}
                                        </span>
                                        <span
                                          aria-hidden="true"
                                          className="text-on-surface-variant"
                                        >
                                          ·
                                        </span>
                                        <span className="text-on-surface-variant tabular-nums">
                                          {bookedCount} booked
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }

                          if (
                            card?.type === 'tokens' &&
                            Array.isArray(card.tokens) &&
                            card.tokens.length > 0
                          ) {
                            return (
                              <div
                                key={`${msg.id}-tokens-${cardIdx}`}
                                className="w-full flex flex-col gap-2 min-w-0"
                              >
                                {card.tokens.map((tok) => (
                                  <div
                                    key={tok.token_id || `${tok.tokenNumber}-${tok.displayDate}`}
                                    className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant p-3 shadow-sm flex flex-col gap-1.5 min-w-0"
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <span className="font-headline text-title-md text-primary tabular-nums">
                                        Token #{tok.tokenNumber}
                                      </span>
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${getTokenStatusBadgeClasses(
                                          tok.status
                                        )}`}
                                      >
                                        {tok.status}
                                      </span>
                                    </div>
                                    <p className="font-title text-label-lg text-on-surface break-words">
                                      {tok.doctorName}
                                    </p>
                                    <p className="font-body text-label-md text-on-surface-variant break-words">
                                      {tok.department} · {tok.displayDate}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            );
                          }

                          return null;
                        })}
                      </div>
                    )}

                  {/* Token Card shown after successful booking */}
                  {msg.bookedToken && (
                    <div
                      id="assistant-booked-token-card"
                      className="w-full rounded border-2 border-primary bg-surface-container-lowest p-gutter-md shadow-sm flex flex-col gap-gutter-xs min-w-0"
                    >
                      <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
                        <span className="font-headline text-title-lg text-primary tabular-nums">
                          Token #{msg.bookedToken.tokenNumber}
                        </span>
                        <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                          {msg.bookedToken.status}
                        </span>
                      </div>
                      <p className="font-title text-title-md text-on-surface break-words">
                        {msg.bookedToken.doctorName}
                      </p>
                      <p className="font-body text-label-md text-on-surface-variant tabular-nums break-words">
                        {msg.bookedToken.department} •{' '}
                        {msg.bookedToken.displayDate || formatDisplayDate(msg.bookedToken.date)}
                      </p>
                      {msg.bookedToken.clinicTimings && (
                        <p className="font-body text-label-sm text-on-surface-variant break-words">
                          Timings: {msg.bookedToken.clinicTimings}
                        </p>
                      )}
                      <Link
                        to="/tokens"
                        className="mt-gutter-xs inline-flex items-center gap-1 min-h-[40px] font-label text-label-md text-primary hover:underline"
                      >
                        <span>View in My Tokens</span>
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          arrow_forward
                        </span>
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Inline Confirm & Cancel Buttons */}
            {pendingConfirmation && !sending && (
              <div
                role="region"
                aria-label="Confirmation required"
                className="rounded border border-primary/40 bg-primary-container/25 p-gutter-md flex flex-col gap-gutter-sm min-w-0"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-label text-label-sm text-primary uppercase tracking-wider">
                    {pendingConfirmation.action === 'cancel_token'
                      ? 'Confirm Cancellation'
                      : 'Confirm Token Booking'}
                  </span>
                  <p className="font-title text-label-lg text-on-surface break-words">
                    {pendingConfirmation.summary?.doctorName} •{' '}
                    {pendingConfirmation.summary?.department}
                  </p>
                  <p className="font-body text-label-md text-on-surface-variant tabular-nums break-words">
                    Date:{' '}
                    {pendingConfirmation.summary?.displayDate ||
                      formatDisplayDate(pendingConfirmation.summary?.date)}
                    {pendingConfirmation.summary?.tokenNumber
                      ? ` • Token #${pendingConfirmation.summary.tokenNumber}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-gutter-sm">
                  <button
                    id="assistant-confirm-btn"
                    type="button"
                    onClick={handleConfirmPending}
                    className="flex-1 min-h-[40px] px-gutter-md py-gutter-xs rounded bg-primary text-on-primary font-label text-label-md hover:bg-primary-hover transition-colors"
                  >
                    Confirm
                  </button>
                  <button
                    id="assistant-cancel-btn"
                    type="button"
                    onClick={handleCancelPending}
                    className="flex-1 min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Typing Indicator */}
            {sending && (
              <div className="flex items-start">
                <div
                  role="status"
                  aria-label="Assistant is typing"
                  className="bg-surface-container-lowest border border-outline-variant rounded-lg rounded-bl-none px-gutter-md py-gutter-sm flex items-center gap-1.5 shadow-sm"
                >
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce" />
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce [animation-delay:120ms]" />
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce [animation-delay:240ms]" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Distinct Error Banner */}
          {chatError && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-xs bg-error-container text-on-error-container border-t border-error/20 flex items-center justify-between gap-gutter-sm text-label-sm"
            >
              <span className="break-words">{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError('')}
                aria-label="Dismiss error"
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Quick Suggestion Chips */}
          <div className="px-gutter-md py-gutter-xs bg-surface-container-low border-t border-outline-variant flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => submitConversation({ userText: chip })}
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-label-sm font-label text-primary hover:bg-primary-container/30 hover:border-primary transition-colors disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input Box & Send Button */}
          <form
            onSubmit={handleFormSubmit}
            className="p-gutter-sm bg-surface-container-lowest border-t border-outline-variant flex items-center gap-gutter-xs"
          >
            <input
              ref={inputRef}
              id="assistant-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={sending}
              placeholder="Type in English or Tanglish..."
              className="flex-1 min-h-[44px] px-gutter-md py-gutter-xs rounded bg-surface border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:opacity-60"
            />
            <button
              id="assistant-send-btn"
              type="submit"
              disabled={sending || !inputText.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center w-11 h-11 rounded bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                send
              </span>
            </button>
          </form>
        </section>
      )}

      {/* Floating Teal Chat Button */}
      <button
        id="btn-open-assistant"
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close AI Booking Assistant' : 'Open AI Booking Assistant'}
        className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded-full bg-primary text-on-primary shadow-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-all duration-state-change ease-state-change"
      >
        <span className="material-symbols-outlined" aria-hidden="true">
          {isOpen ? 'close' : 'chat'}
        </span>
        <span className="font-label text-label-lg">
          {isOpen ? 'Close' : 'AI Assistant'}
        </span>
      </button>
    </div>
  );
}
