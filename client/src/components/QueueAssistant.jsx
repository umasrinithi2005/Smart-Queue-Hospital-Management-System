import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import HOSPITAL, { getEmergencyNoticeText } from '../config/hospital';
import { useAuth } from '../context/AuthContext';
import { sendQueueAgentMessage } from '../services/queueAgent';
import { formatDisplayDate } from '../utils/dateUtils';

const QUICK_CHIPS = [
  'Book a token',
  'My token status',
  'Which department for fever?',
];

const INITIAL_ASSISTANT_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content: `Vanakkam! Welcome to ${HOSPITAL.name}. I can help you book a token, check doctors and dates, or see your queue status.`,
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

function splitMarkdownTableCells(rawLine) {
  let line = String(rawLine || '').trim();
  if (!line.includes('|')) return [];
  if (line.startsWith('|')) line = line.slice(1);
  if (line.endsWith('|')) line = line.slice(0, -1);
  return line.split('|').map((cell) => cell.trim());
}

function isTableRowLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line.includes('|')) return false;
  if (MARKDOWN_TABLE_SEPARATOR_REGEX.test(line)) return true;
  return splitMarkdownTableCells(line).length >= 2;
}

function sanitizeLineForUi(rawLine) {
  let line = String(rawLine || '').replace(/^\s*#{1,6}\s+/, '');
  line = line.replace(/^\s*[-*•]\s+/, '');
  return line.replace(/\|/g, ' ').replace(/\s*---+\s*/g, ' ').trimEnd();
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

  const rawLines = String(text).split(/\r?\n/);
  const blocks = [];
  let idx = 0;

  while (idx < rawLines.length) {
    // Group consecutive markdown pipe-table rows into a proper table block
    if (
      isTableRowLine(rawLines[idx]) &&
      idx + 1 < rawLines.length &&
      isTableRowLine(rawLines[idx + 1])
    ) {
      const tableLines = [];
      while (idx < rawLines.length && isTableRowLine(rawLines[idx])) {
        if (!MARKDOWN_TABLE_SEPARATOR_REGEX.test(rawLines[idx])) {
          const cells = splitMarkdownTableCells(rawLines[idx]);
          if (cells.length > 0) {
            tableLines.push(cells);
          }
        }
        idx += 1;
      }
      if (tableLines.length > 0) {
        blocks.push({ type: 'table', rows: tableLines });
      }
      continue;
    }

    const textLines = [];
    while (
      idx < rawLines.length &&
      !(
        isTableRowLine(rawLines[idx]) &&
        idx + 1 < rawLines.length &&
        isTableRowLine(rawLines[idx + 1])
      )
    ) {
      if (
        !MARKDOWN_TABLE_SEPARATOR_REGEX.test(rawLines[idx]) &&
        !MARKDOWN_HR_REGEX.test(rawLines[idx])
      ) {
        textLines.push(sanitizeLineForUi(rawLines[idx]));
      }
      idx += 1;
    }

    while (textLines.length > 0 && textLines[0] === '') textLines.shift();
    while (textLines.length > 0 && textLines[textLines.length - 1] === '') textLines.pop();

    if (textLines.length > 0) {
      blocks.push({ type: 'text', lines: textLines });
    }
  }

  return blocks.map((block, bIdx) => {
    if (block.type === 'table') {
      const [headerRow, ...bodyRows] = block.rows;
      const colCount = Math.max(headerRow.length, ...bodyRows.map((r) => r.length));
      const normalizedHeader = Array.from({ length: colCount }, (_, ci) => headerRow[ci] || '');

      return (
        <div
          key={`block-table-${bIdx}`}
          className="my-2 w-full overflow-x-auto rounded-md border border-outline-variant bg-surface-container-lowest"
        >
          <table className="w-full text-left border-collapse text-label-sm">
            <thead className="bg-primary-container/40 text-on-primary-container">
              <tr>
                {normalizedHeader.map((cell, ci) => (
                  <th
                    key={`th-${ci}`}
                    className="px-2.5 py-2 font-semibold border-b border-outline-variant whitespace-nowrap"
                  >
                    {renderInlineMarkdown(cell, `b${bIdx}-th-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr
                  key={`tr-${ri}`}
                  className="border-t border-outline-variant/60 odd:bg-surface-container-lowest even:bg-surface-container-low/40"
                >
                  {normalizedHeader.map((_, ci) => (
                    <td
                      key={`td-${ci}`}
                      className="px-2.5 py-2 text-on-surface align-top break-words"
                    >
                      {renderInlineMarkdown(row[ci] || '-', `b${bIdx}-r${ri}-c${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div key={`block-text-${bIdx}`} className={bIdx > 0 ? 'mt-2' : ''}>
        {block.lines.map((line, lIdx) => (
          <span key={`line-${lIdx}`}>
            {lIdx > 0 && <br />}
            {renderInlineMarkdown(line, `b${bIdx}-l${lIdx}`)}
          </span>
        ))}
      </div>
    );
  });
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
  const [dismissedDeptCards, setDismissedDeptCards] = useState({});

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
        bookedToken: res.bookedToken || res.rescheduledToken || null,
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

      if (res.bookedToken || res.rescheduledToken || res.cancelledTokenId) {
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

  const handleShowDepartmentDoctors = (department, cardKey) => {
    if (!department || sending) return;
    setDismissedDeptCards((prev) => ({ ...prev, [cardKey]: 'shown' }));
    const nextCtx = {
      doctor_id: '',
      doctor_name: '',
      department,
      date: null,
      displayDate: null,
    };
    setSelectionContext(nextCtx);
    submitConversation({
      userText: `Show ${department} doctors`,
      tappedAction: {
        type: 'show_department_doctors',
        department,
      },
      nextSelectionContext: nextCtx,
    });
  };

  const handleDismissDepartmentCard = (cardKey) => {
    if (sending) return;
    setDismissedDeptCards((prev) => ({ ...prev, [cardKey]: 'dismissed' }));
    setMessages((prev) => [
      ...prev,
      {
        id: `assistant-dept-dismissed-${Date.now()}`,
        role: 'assistant',
        content: 'Okay, not a problem. Let me know anytime if you want to see doctors or book a token.',
      },
    ]);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitConversation({ userText: inputText, confirmed: false });
  };

  const handleConfirmPending = () => {
    if (!pendingConfirmation || sending) return;
    const labelMap = {
      cancel_token: 'Confirmed cancellation',
      reschedule_token: 'Confirmed reschedule',
      book_token: 'Confirmed booking',
    };
    submitConversation({
      userText: labelMap[pendingConfirmation.action] || 'Confirmed action',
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
          aria-label={`${HOSPITAL.shortName} Assistant`}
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
                  {HOSPITAL.shortName} Assistant
                </h2>
                <span className="font-body text-label-sm text-on-primary/85">
                  English &amp; Tanglish support
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={`Close ${HOSPITAL.shortName} Assistant`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-on-primary/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          {/* Hospital Emergency Notice */}
          <div
            role="note"
            className="px-gutter-md py-1.5 bg-error-container/50 border-b border-error/20 text-on-error-container flex items-center gap-1.5 text-[11px] leading-snug"
          >
            <span className="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">
              emergency
            </span>
            <span>{getEmergencyNoticeText()}</span>
          </div>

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
                    className={`${
                      isUser ? 'max-w-[85%]' : 'max-w-[95%]'
                    } rounded-lg px-gutter-md py-gutter-sm text-body-md break-words ${
                      isUser
                        ? 'bg-primary text-on-primary rounded-br-none whitespace-pre-wrap'
                        : 'bg-surface-container-lowest text-on-surface border border-outline-variant rounded-bl-none shadow-sm'
                    }`}
                  >
                    {isUser
                      ? msg.content
                      : renderFormattedAssistantMessage(msg.content)}
                  </div>

                  {/* Structured UI Cards (doctors table, date chips, token cards) */}
                  {!isUser &&
                    Array.isArray(msg.uiCards) &&
                    msg.uiCards.length > 0 && (
                      <div className="w-full flex flex-col gap-2 min-w-0">
                        {msg.uiCards.map((card, cardIdx) => {
                          if (card?.type === 'department' && card.department) {
                            const deptCardKey = `${msg.id}-dept-${cardIdx}`;
                            const isHandled = Boolean(dismissedDeptCards[deptCardKey]);

                            return (
                              <div
                                key={deptCardKey}
                                className={`w-full rounded-lg border p-3 shadow-sm flex flex-col gap-2.5 min-w-0 ${
                                  card.isEmergency
                                    ? 'bg-surface-container-lowest border-error/40'
                                    : 'bg-surface-container-lowest border-primary/40'
                                }`}
                              >
                                {card.isSelfHarm && (
                                  <div
                                    role="alert"
                                    className="rounded-md bg-warning-container/80 border border-warning/40 px-2.5 py-2 flex items-start gap-2 text-on-warning-container text-label-sm"
                                  >
                                    <span
                                      className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
                                      aria-hidden="true"
                                    >
                                      support_agent
                                    </span>
                                    <span className="break-words leading-snug">
                                      Please reach out to someone you trust and visit the Emergency
                                      Department right away, or call the free 24x7 Tele-MANAS
                                      helpline at 14416 (India).
                                    </span>
                                  </div>
                                )}

                                {card.isEmergency && !card.isSelfHarm && (
                                  <div
                                    role="alert"
                                    className="rounded-md bg-error-container/70 border border-error/30 px-2.5 py-2 flex items-start gap-2 text-on-error-container text-label-sm"
                                  >
                                    <span
                                      className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
                                      aria-hidden="true"
                                    >
                                      emergency
                                    </span>
                                    <span className="break-words leading-snug">
                                      If symptoms are severe or sudden (sweating, trouble
                                      breathing, heavy bleeding), go to the Emergency Department
                                      immediately or call 108.
                                    </span>
                                  </div>
                                )}

                                <div className="flex flex-col gap-1 min-w-0">
                                  <span className="font-label text-[11px] uppercase tracking-wider text-primary font-semibold">
                                    Suggested Department
                                  </span>
                                  <p className="font-title text-title-md text-on-surface break-words">
                                    {card.department}
                                  </p>
                                  {card.reason && (
                                    <p className="font-body text-label-md text-on-surface-variant break-words">
                                      {card.reason}
                                    </p>
                                  )}
                                </div>

                                {!isHandled && (
                                  <div className="flex items-center gap-2 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={sending}
                                      onClick={() =>
                                        handleShowDepartmentDoctors(card.department, deptCardKey)
                                      }
                                      className="flex-1 min-h-[40px] px-3 py-2 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-50"
                                    >
                                      Show doctors
                                    </button>
                                    <button
                                      type="button"
                                      disabled={sending}
                                      onClick={() => handleDismissDepartmentCard(deptCardKey)}
                                      className="min-h-[40px] px-3 py-2 rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-sm hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-50"
                                    >
                                      Not now
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          }

                          if (
                            card?.type === 'doctors' &&
                            Array.isArray(card.doctors) &&
                            card.doctors.length > 0
                          ) {
                            return (
                              <div
                                key={`${msg.id}-doctors-${cardIdx}`}
                                className="w-full rounded-lg bg-surface-container-lowest border border-outline-variant shadow-sm overflow-hidden min-w-0"
                              >
                                {card.department && (
                                  <div className="px-3 py-2 bg-primary-container/25 border-b border-outline-variant flex items-center justify-between gap-2 min-w-0">
                                    <span className="font-label text-label-sm text-on-primary-container font-semibold break-words min-w-0">
                                      {card.department} Doctors
                                    </span>
                                    <span className="font-body text-label-sm text-on-surface-variant tabular-nums shrink-0">
                                      {card.doctors.length} found
                                    </span>
                                  </div>
                                )}
                                <div className="w-full overflow-x-auto">
                                  <table className="w-full table-fixed text-left border-collapse text-[12px] leading-snug">
                                    <thead className="bg-surface-container-low text-on-surface-variant">
                                      <tr>
                                        <th className="w-[28%] px-2 py-2 font-semibold border-b border-outline-variant">
                                          Doctor
                                        </th>
                                        <th className="w-[21%] px-1.5 py-2 font-semibold border-b border-outline-variant">
                                          Qual.
                                        </th>
                                        <th className="w-[31%] px-1.5 py-2 font-semibold border-b border-outline-variant">
                                          Timings
                                        </th>
                                        <th className="w-[20%] px-2 py-2 font-semibold border-b border-outline-variant text-right">
                                          Select
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {card.doctors.map((doc) => (
                                        <tr
                                          key={doc.doctor_id || doc.name}
                                          className="border-t border-outline-variant/60 odd:bg-surface-container-lowest even:bg-surface-container-low/30"
                                        >
                                          <td className="px-2 py-2 align-middle font-title font-semibold text-on-surface break-words">
                                            {doc.name}
                                          </td>
                                          <td className="px-1.5 py-2 align-middle text-on-surface-variant break-words">
                                            {doc.qualification || 'General'}
                                          </td>
                                          <td className="px-1.5 py-2 align-middle text-primary font-medium break-words">
                                            {doc.timings || 'Not set'}
                                          </td>
                                          <td className="px-2 py-2 align-middle text-right">
                                            <button
                                              type="button"
                                              disabled={sending}
                                              onClick={() =>
                                                handleSelectDoctor(doc, card.department)
                                              }
                                              className="w-full min-h-[40px] px-2 py-1.5 rounded-md bg-primary text-on-primary font-label text-[12px] hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-50"
                                            >
                                              Select
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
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
                      : pendingConfirmation.action === 'reschedule_token'
                        ? 'Confirm Token Reschedule'
                        : 'Confirm Token Booking'}
                  </span>
                  <p className="font-title text-label-lg text-on-surface break-words">
                    {pendingConfirmation.summary?.doctorName} •{' '}
                    {pendingConfirmation.summary?.department}
                  </p>
                  <p className="font-body text-label-md text-on-surface-variant tabular-nums break-words">
                    {pendingConfirmation.action === 'reschedule_token' &&
                    pendingConfirmation.summary?.oldDisplayDate
                      ? `${pendingConfirmation.summary.oldDisplayDate} → ${
                          pendingConfirmation.summary?.displayDate ||
                          formatDisplayDate(pendingConfirmation.summary?.date)
                        }`
                      : `Date: ${
                          pendingConfirmation.summary?.displayDate ||
                          formatDisplayDate(pendingConfirmation.summary?.date)
                        }`}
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
        aria-label={
          isOpen
            ? `Close ${HOSPITAL.shortName} Assistant`
            : `Open ${HOSPITAL.shortName} Assistant`
        }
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
