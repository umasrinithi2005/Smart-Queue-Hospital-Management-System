import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { formatDisplayDate } from '../utils/dateUtils';
import { formatDateTimeTo12h } from '../utils/time';

/**
 * Helper to derive a consistent YYYY-MM-DD appointment date string from a report.
 */
const getReportDate = (report) => {
  if (report?.token?.appointmentDate) return report.token.appointmentDate;
  if (report?.token?.date) return report.token.date;
  if (report?.createdAt) return String(report.createdAt).slice(0, 10);
  return '';
};

/**
 * Patient Reports & Consultations page styled to match the SmartQueue Stitch design.
 * Loads reports from GET /api/reports/my, supports search and date filtering,
 * displays a prescription details modal, and downloads PDF reports via jsPDF.
 */
export default function PatientReportsPage() {
  const { user } = useAuth();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [selectedReport, setSelectedReport] = useState(null);
  const [downloadingReportId, setDownloadingReportId] = useState(null);
  const [downloadError, setDownloadError] = useState('');
  const [actionToast, setActionToast] = useState('');

  const fetchReports = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/reports/my');
      setReports(data.reports || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your reports. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    const loadInitialReports = async () => {
      try {
        const { data } = await api.get('/reports/my');
        if (!active) return;
        setReports(data.reports || []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load your reports. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadInitialReports();
    return () => {
      active = false;
    };
  }, []);

  // Filter reports by search query and optional date
  const filteredReports = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return reports.filter((report) => {
      const reportDate = getReportDate(report);
      if (dateFilter && reportDate !== dateFilter) {
        return false;
      }

      if (!query) return true;

      const doctorName = (report.doctor?.name || '').toLowerCase();
      const department = (
        report.token?.department ||
        report.doctor?.department ||
        ''
      ).toLowerCase();
      const notes = (report.notes || '').toLowerCase();
      const advice = (report.advice || '').toLowerCase();

      return (
        doctorName.includes(query) ||
        department.includes(query) ||
        notes.includes(query) ||
        advice.includes(query)
      );
    });
  }, [reports, searchQuery, dateFilter]);

  const handleDownloadReport = async (report) => {
    if (!report || downloadingReportId) return;
    setDownloadError('');
    setDownloadingReportId(report._id);
    try {
      const { downloadReportPdf } = await import('../utils/generateReportPdf');
      downloadReportPdf(report, user);
      const dateLabel = getReportDate(report) || 'consultation';
      const tokenPart = report.token?.tokenNumber ? ` (Token #${report.token.tokenNumber})` : '';
      setActionToast(`Downloaded prescription PDF${tokenPart} for ${dateLabel}.`);
    } catch (err) {
      console.error('Prescription PDF generation error:', err);
      setDownloadError(err?.message || 'Failed to generate prescription PDF. Please try again.');
    } finally {
      setDownloadingReportId(null);
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setDateFilter('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar />

      <main className="flex-1 w-full max-w-5xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-lg">
        {/* Page Header */}
        <section className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            Reports &amp; Consultations
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty">
            Review your past hospital visits, clinical notes, and prescriptions.
          </p>
        </section>

        {/* Search Box & Date Filter */}
        <section
          aria-label="Filter consultations"
          className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-md md:p-gutter-lg shadow-sm grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-end"
        >
          <label className="md:col-span-8 flex flex-col gap-gutter-xs w-full">
            <span className="font-label text-label-md text-on-surface">
              Search consultations
            </span>
            <div className="relative flex items-center">
              <span
                aria-hidden="true"
                className="material-symbols-outlined absolute left-gutter-md text-outline pointer-events-none"
              >
                search
              </span>
              <input
                id="search-consultations"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doctor, dept, or note"
                className="w-full min-h-[52px] pl-12 pr-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
              />
            </div>
          </label>

          <label className="md:col-span-4 flex flex-col gap-gutter-xs w-full">
            <span className="font-label text-label-md text-on-surface">Filter by date</span>
            <input
              id="date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
            />
          </label>
        </section>

        {/* Inline Action Feedback */}
        {downloadError && (
          <div
            role="alert"
            className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-label text-label-lg">{downloadError}</p>
            </div>
            <button
              type="button"
              onClick={() => setDownloadError('')}
              aria-label="Dismiss PDF error"
              className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-error/10"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        {actionToast && (
          <div
            id="action-toast"
            role="status"
            className="p-gutter-md rounded bg-primary-container text-on-primary-container border border-primary flex items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                info
              </span>
              <p className="font-label text-label-lg">{actionToast}</p>
            </div>
            <button
              type="button"
              onClick={() => setActionToast('')}
              aria-label="Dismiss notification"
              className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-primary/10"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-label="Loading consultations"
            className="flex flex-col gap-gutter-md"
          >
            {[1, 2].map((item) => (
              <div
                key={item}
                className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm animate-pulse flex flex-col gap-gutter-md"
              >
                <div className="flex justify-between gap-gutter-md border-b border-outline-variant pb-gutter-md">
                  <div className="flex flex-col gap-gutter-xs w-48">
                    <div className="h-6 w-40 rounded bg-surface-container" />
                    <div className="h-4 w-28 rounded bg-surface-container-low" />
                  </div>
                  <div className="h-5 w-24 rounded bg-surface-container-low" />
                </div>
                <div className="h-12 w-full rounded bg-surface-container-low" />
                <div className="flex gap-gutter-sm">
                  <div className="h-12 w-44 rounded bg-surface-container" />
                  <div className="h-12 w-44 rounded bg-surface-container-low" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div
            role="alert"
            className="rounded border border-error/30 bg-error-container p-gutter-lg text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-label text-label-lg">{error}</p>
            </div>
            <button
              type="button"
              onClick={fetchReports}
              className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              Retry
            </button>
          </div>
        )}

        {/* Empty State (No consultations at all) */}
        {!loading && !error && reports.length === 0 && (
          <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl shadow-sm flex flex-col items-center text-center gap-gutter-md py-section">
            <span className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-container text-on-primary-container">
              <span className="material-symbols-outlined" aria-hidden="true">
                folder_open
              </span>
            </span>
            <div className="flex flex-col gap-gutter-xs max-w-md">
              <h2 className="font-headline text-headline-md text-on-surface">
                No consultations yet
              </h2>
              <p className="font-body text-body-lg text-on-surface-variant text-pretty">
                Your completed hospital visits, prescriptions, and downloadable reports will appear
                here after your first consultation.
              </p>
            </div>
            <Link
              to="/"
              className="mt-gutter-sm inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[52px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
            >
              <span>Book a token</span>
            </Link>
          </article>
        )}

        {/* No Matches for Current Filter */}
        {!loading && !error && reports.length > 0 && filteredReports.length === 0 && (
          <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl shadow-sm flex flex-col items-center text-center gap-gutter-md">
            <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-surface-container-low text-outline">
              <span className="material-symbols-outlined" aria-hidden="true">
                search_off
              </span>
            </span>
            <div className="flex flex-col gap-gutter-xs max-w-md">
              <h2 className="font-title text-title-lg text-on-surface">
                No matching consultations
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Try clearing your search keyword or selected date filter.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-label-lg transition-colors duration-state-change ease-state-change"
            >
              Clear filters
            </button>
          </article>
        )}

        {/* Past Consultations List */}
        {!loading && !error && filteredReports.length > 0 && (
          <section aria-label="Past consultations" className="flex flex-col gap-gutter-md">
            {filteredReports.map((report) => {
              const reportDate = getReportDate(report);
              const department =
                report.token?.department || report.doctor?.department || '—';

              return (
                <article
                  key={report._id}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
                >
                  <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <h2 className="font-title text-title-lg text-on-surface">
                        {report.doctor?.name || 'Doctor'}
                      </h2>
                      <p className="font-label text-label-md text-primary">{department}</p>
                    </div>
                    <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                      {reportDate
                        ? `Appointment Date: ${formatDisplayDate(reportDate)} (${reportDate})`
                        : 'Appointment Date: Not set'}
                      {report.createdAt
                        ? ` • ${formatDateTimeTo12h(report.createdAt)}`
                        : ''}
                    </span>
                  </header>

                  <p className="font-body text-body-md text-on-surface max-w-prose text-pretty">
                    {report.notes || 'No clinical notes recorded for this visit.'}
                  </p>

                  <footer className="pt-gutter-xs flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => setSelectedReport(report)}
                      className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        prescriptions
                      </span>
                      <span>View prescription</span>
                    </button>

                    <button
                      type="button"
                      disabled={downloadingReportId === report._id}
                      onClick={() => handleDownloadReport(report)}
                      className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        download
                      </span>
                      <span>
                        {downloadingReportId === report._id ? 'Generating PDF...' : 'Download PDF'}
                      </span>
                    </button>
                  </footer>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Prescription Details Modal */}
      {selectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="prescription-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 px-gutter-md py-gutter-lg overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded bg-surface-container-lowest border border-outline-variant p-gutter-lg md:p-gutter-xl shadow-lg flex flex-col gap-gutter-lg">
            {/* Modal Header */}
            <header className="flex items-start justify-between gap-gutter-md border-b border-outline-variant pb-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <h2
                  id="prescription-modal-title"
                  className="font-headline text-headline-md text-on-surface"
                >
                  Prescription Details
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {selectedReport.doctor?.name || 'Doctor'} •{' '}
                  {selectedReport.token?.department ||
                    selectedReport.doctor?.department ||
                    '—'}{' '}
                  • Appointment Date:{' '}
                  {getReportDate(selectedReport)
                    ? `${formatDisplayDate(getReportDate(selectedReport))} (${getReportDate(selectedReport)})`
                    : 'Not set'}
                  {selectedReport.createdAt
                    ? ` • ${formatDateTimeTo12h(selectedReport.createdAt)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                aria-label="Close prescription modal"
                className="inline-flex items-center justify-center w-10 h-10 rounded text-outline hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {/* Medicines Section */}
            <section className="flex flex-col gap-gutter-sm">
              <h3 className="font-title text-title-md text-on-surface">Medicines</h3>
              {Array.isArray(selectedReport.medicines) && selectedReport.medicines.length > 0 ? (
                <div className="flex flex-col gap-gutter-sm">
                  {selectedReport.medicines.map((med, idx) => (
                    <div
                      key={`${med.name}-${idx}`}
                      className="p-gutter-md rounded bg-surface-container-low border border-outline-variant grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          Medicine
                        </span>
                        <span className="font-label text-label-lg text-on-surface">{med.name}</span>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          Dosage
                        </span>
                        <span className="font-body text-body-md text-on-surface">
                          {med.dosage || 'As directed'}
                        </span>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          Duration
                        </span>
                        <span className="font-body text-body-md text-on-surface">
                          {med.duration || '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-body text-body-md text-on-surface-variant">
                  No medicines prescribed for this consultation.
                </p>
              )}
            </section>

            {/* Clinical Notes */}
            {selectedReport.notes && (
              <section className="flex flex-col gap-gutter-xs">
                <h3 className="font-title text-title-md text-on-surface">Clinical Notes</h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  {selectedReport.notes}
                </p>
              </section>
            )}

            {/* Doctor's Advice */}
            <section className="p-gutter-md rounded bg-primary-container/50 border border-primary/20 flex flex-col gap-gutter-xs">
              <h3 className="font-title text-title-md text-on-primary-container">Advice</h3>
              <p className="font-body text-body-md text-on-primary-container">
                {selectedReport.advice || 'No additional advice provided.'}
              </p>
            </section>

            {/* Modal Footer */}
            <footer className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-label-lg transition-colors duration-state-change ease-state-change"
              >
                Close
              </button>
              <button
                type="button"
                disabled={downloadingReportId === selectedReport._id}
                onClick={() => handleDownloadReport(selectedReport)}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  download
                </span>
                <span>
                  {downloadingReportId === selectedReport._id ? 'Generating PDF...' : 'Download PDF'}
                </span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-outline-variant bg-surface-container-lowest mt-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md">
          <p className="font-body text-body-md text-on-surface-variant">
            Need assistance? Visit the Main Reception Desk.
          </p>
          <span className="font-label text-label-md text-on-surface-variant">
            SmartQueue Hospital System
          </span>
        </div>
      </footer>
    </div>
  );
}
