import { useEffect, useMemo, useState } from 'react';
import DoctorLayout from '../components/DoctorLayout';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getLocalTodayDateString } from '../utils/dateUtils';
import { formatDateTimeTo12h } from '../utils/time';

const EMPTY_MEDICINE = () => ({ name: '', dosage: '', duration: '' });

const STATUS_BADGE_CLASSES = {
  Completed: 'bg-success-container text-on-success-container',
  'In Progress': 'bg-primary-container text-on-primary-container',
  Waiting: 'bg-warning-container text-on-warning-container',
};

const getFormattedToday = () =>
  new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

/**
 * Doctor Prescribe Reports page styled to match the SmartQueue Stitch design.
 * Left: today's patients list from GET /api/doctor/appointments.
 * Right: consultation notes, dynamic medicines list (name, dosage, duration), advice,
 * and Save prescription calling POST /api/reports.
 */
export default function DoctorPrescribePage() {
  const { user } = useAuth();

  const [todayLabel] = useState(getFormattedToday);
  const [appointments, setAppointments] = useState([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [patientsError, setPatientsError] = useState('');

  const [selectedTokenId, setSelectedTokenId] = useState('');
  const [notes, setNotes] = useState('');
  const [medicines, setMedicines] = useState([EMPTY_MEDICINE()]);
  const [advice, setAdvice] = useState('');

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');
  const [savedReport, setSavedReport] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const doctorDisplayName = useMemo(() => {
    if (!user?.name) return 'Doctor';
    return /^dr\.?\s/i.test(user.name) ? user.name : `Dr. ${user.name}`;
  }, [user]);

  const loadAppointments = async () => {
    const todayStr = getLocalTodayDateString();
    setLoadingPatients(true);
    setPatientsError('');
    try {
      const { data } = await api.get('/doctor/appointments', {
        params: { date: todayStr, today: todayStr },
      });
      const eligible = (data.appointments || []).filter((t) => t.status !== 'Cancelled');
      setAppointments(eligible);

      if (eligible.length > 0) {
        const preferred =
          eligible.find((t) => t.status === 'In Progress') ||
          eligible.find((t) => t.status === 'Completed') ||
          eligible[0];
        setSelectedTokenId((prev) =>
          prev && eligible.some((t) => t._id === prev) ? prev : preferred._id
        );
      }
    } catch (err) {
      setPatientsError(
        err.response?.data?.message || 'Unable to load today’s patients. Please try again.'
      );
    } finally {
      setLoadingPatients(false);
    }
  };

  useEffect(() => {
    let active = true;

    const fetchInitial = async () => {
      const todayStr = getLocalTodayDateString();
      try {
        const { data } = await api.get('/doctor/appointments', {
          params: { date: todayStr, today: todayStr },
        });
        if (!active) return;
        const eligible = (data.appointments || []).filter((t) => t.status !== 'Cancelled');
        setAppointments(eligible);

        if (eligible.length > 0) {
          const preferred =
            eligible.find((t) => t.status === 'In Progress') ||
            eligible.find((t) => t.status === 'Completed') ||
            eligible[0];
          setSelectedTokenId(preferred._id);
        }
        setPatientsError('');
      } catch (err) {
        if (!active) return;
        setPatientsError(
          err.response?.data?.message || 'Unable to load today’s patients. Please try again.'
        );
      } finally {
        if (active) setLoadingPatients(false);
      }
    };

    fetchInitial();
    return () => {
      active = false;
    };
  }, []);

  const selectedAppointment = useMemo(
    () => appointments.find((t) => t._id === selectedTokenId) || null,
    [appointments, selectedTokenId]
  );

  const resetFormFields = () => {
    setNotes('');
    setMedicines([EMPTY_MEDICINE()]);
    setAdvice('');
    setFieldErrors({});
  };

  const handleSelectPatient = (tokenId) => {
    setSelectedTokenId(tokenId);
    setSaveSuccess('');
    setSaveError('');
    setSavedReport(null);
    setFieldErrors({});
  };

  const handleAddMedicine = () => {
    setMedicines((prev) => [...prev, EMPTY_MEDICINE()]);
    if (saveSuccess) setSaveSuccess('');
  };

  const handleRemoveMedicine = (index) => {
    if (medicines.length <= 1) return;
    setMedicines((prev) => prev.filter((_, idx) => idx !== index));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.medicines;
      return next;
    });
  };

  const handleMedicineChange = (index, field, value) => {
    setMedicines((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
    if (fieldErrors.medicines?.[index]?.[field]) {
      setFieldErrors((prev) => {
        const updatedMeds = [...(prev.medicines || [])];
        updatedMeds[index] = { ...(updatedMeds[index] || {}), [field]: '' };
        return { ...prev, medicines: updatedMeds };
      });
    }
    if (saveError) setSaveError('');
    if (saveSuccess) setSaveSuccess('');
  };

  const validate = () => {
    const errors = {};

    if (!selectedAppointment) {
      errors.patient = 'Please select a patient from Today’s Patients list.';
    }

    if (!notes.trim()) {
      errors.notes = 'Diagnosis / consultation notes are required.';
    }

    const medErrors = medicines.map((med) => {
      const rowErr = {};
      if (!med.name.trim()) rowErr.name = 'Required';
      if (!med.dosage.trim()) rowErr.dosage = 'Required';
      if (!med.duration.trim()) rowErr.duration = 'Required';
      return rowErr;
    });

    if (medErrors.some((row) => Object.keys(row).length > 0)) {
      errors.medicines = medErrors;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveSuccess('');
    setSaveError('');

    if (!validate()) return;

    setSubmitting(true);
    try {
      const { data } = await api.post('/reports', {
        tokenId: selectedAppointment._id,
        notes: notes.trim(),
        medicines: medicines.map((m) => ({
          name: m.name.trim(),
          dosage: m.dosage.trim(),
          duration: m.duration.trim(),
        })),
        advice: advice.trim(),
      });

      setSavedReport(data.report || null);
      setSaveSuccess('Saved. Patient can view it in Reports.');
    } catch (err) {
      setSaveError(
        err.response?.data?.message || 'Unable to save prescription. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    resetFormFields();
    setSaveSuccess('');
    setSaveError('');
    setSavedReport(null);
  };

  const handleDownloadSavedPdf = async () => {
    if (!savedReport || downloadingPdf) return;
    setDownloadingPdf(true);
    setSaveError('');
    try {
      const { downloadReportPdf } = await import('../utils/generateReportPdf');
      downloadReportPdf(savedReport, savedReport.patient || selectedAppointment?.patient);
    } catch (err) {
      console.error('Doctor prescription PDF error:', err);
      setSaveError(err?.message || 'Unable to generate PDF. Please try again.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const getInputBorderClass = (hasError) =>
    hasError
      ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  return (
    <DoctorLayout>
      {/* Page Header */}
      <header className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
          Prescribe Reports
        </h1>
        <p className="font-body text-body-lg text-on-surface-variant tabular-nums">
          {doctorDisplayName} • {user?.department || 'Department not set'} • {todayLabel}
        </p>
      </header>

      {/* Two-Column Layout: Left Patient List / Right Prescription Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Side: Today's Patients List */}
        <section
          aria-labelledby="patient-select-heading"
          className="lg:col-span-4 bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <h2 id="patient-select-heading" className="font-title text-title-lg text-on-surface">
            Today&apos;s Patients
          </h2>

          {loadingPatients && (
            <div role="status" aria-label="Loading patients" className="flex flex-col gap-gutter-sm">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-20 rounded bg-surface-container-low animate-pulse"
                />
              ))}
            </div>
          )}

          {!loadingPatients && patientsError && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container p-gutter-md text-on-error-container flex flex-col gap-gutter-sm"
            >
              <p className="font-label text-label-md">{patientsError}</p>
              <button
                type="button"
                onClick={loadAppointments}
                className="self-start px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-sm"
              >
                Retry
              </button>
            </div>
          )}

          {!loadingPatients && !patientsError && appointments.length === 0 && (
            <div className="p-gutter-md rounded bg-surface-container-low border border-outline-variant text-center">
              <p className="font-body text-body-md text-on-surface-variant">
                No patients scheduled for today yet.
              </p>
            </div>
          )}

          {!loadingPatients && !patientsError && appointments.length > 0 && (
            <div className="flex flex-col gap-gutter-sm" role="listbox" aria-label="Select a patient">
              {appointments.map((appt) => {
                const isSelected = appt._id === selectedTokenId;
                const badgeClass =
                  STATUS_BADGE_CLASSES[appt.status] || STATUS_BADGE_CLASSES.Waiting;

                return (
                  <button
                    key={appt._id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectPatient(appt._id)}
                    className={
                      isSelected
                        ? 'w-full text-left p-gutter-md rounded bg-primary-container/40 border-2 border-primary flex flex-col items-start gap-gutter-sm transition-colors duration-state-change ease-state-change'
                        : 'w-full text-left p-gutter-md rounded bg-surface-container-lowest border border-outline-variant hover:border-primary hover:bg-surface-container-low flex flex-col items-start gap-gutter-sm transition-colors duration-state-change ease-state-change'
                    }
                  >
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-lg text-on-surface">
                        {appt.patient?.name || 'Patient'}
                      </span>
                      <span
                        className={`font-body text-body-md tabular-nums ${
                          isSelected ? 'text-primary' : 'text-on-surface-variant'
                        }`}
                      >
                        Token {appt.tokenNumber} • {appt.date || todayLabel} • {formatDateTimeTo12h(appt.createdAt)}
                      </span>
                    </div>
                    <span
                      className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${badgeClass}`}
                    >
                      {appt.status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Side: Prescription & Consultation Form */}
        <section aria-labelledby="prescription-form-heading" className="lg:col-span-8">
          <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="border-b border-outline-variant pb-gutter-md">
              <h2
                id="prescription-form-heading"
                className="font-headline text-headline-md text-on-surface"
              >
                Consultation &amp; Prescription
              </h2>
            </header>

            {/* Success Banner */}
            {saveSuccess && (
              <div
                id="save-success-banner"
                role="status"
                className="p-gutter-md rounded bg-success-container text-on-success-container border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    check_circle
                  </span>
                  <p className="font-label text-label-lg">{saveSuccess}</p>
                </div>
                {savedReport && (
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={handleDownloadSavedPdf}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors disabled:opacity-60 shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      download
                    </span>
                    <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Error Banner */}
            {(saveError || fieldErrors.patient) && (
              <div
                role="alert"
                className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center gap-gutter-sm"
              >
                <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                  error
                </span>
                <p className="font-label text-label-lg">{saveError || fieldErrors.patient}</p>
              </div>
            )}

            <form id="prescription-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-lg">
              {/* Read-only Patient Name & Token */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-md text-on-surface-variant">
                    Patient Name
                  </span>
                  <input
                    id="ro-patient-name"
                    type="text"
                    value={selectedAppointment?.patient?.name || 'No patient selected'}
                    readOnly
                    className="w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-low border border-outline-variant text-body-lg text-on-surface cursor-default focus:outline-none"
                  />
                </label>

                <label htmlFor="ro-patient-token" className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-md text-on-surface-variant">Token</span>
                  <input
                    id="ro-patient-token"
                    aria-label="Token"
                    type="text"
                    value={selectedAppointment ? `Token ${selectedAppointment.tokenNumber}` : '—'}
                    readOnly
                    className="w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-low border border-outline-variant text-body-lg text-primary font-semibold tabular-nums cursor-default focus:outline-none"
                  />
                </label>
              </div>

              {/* Diagnosis / Consultation Notes */}
              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">
                  Diagnosis / consultation notes
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (fieldErrors.notes) {
                      setFieldErrors((prev) => ({ ...prev, notes: '' }));
                    }
                    if (saveSuccess) setSaveSuccess('');
                  }}
                  placeholder="Enter clinical findings and diagnosis"
                  aria-invalid={Boolean(fieldErrors.notes)}
                  className={`w-full px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    fieldErrors.notes
                  )}`}
                />
                {fieldErrors.notes && (
                  <span className="text-label-md text-error">{fieldErrors.notes}</span>
                )}
              </label>

              {/* Medicines Section */}
              <section
                aria-label="Medicines"
                className="flex flex-col gap-gutter-md p-gutter-md rounded bg-surface-container-low border border-outline-variant"
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <h3 className="font-title text-title-md text-on-surface">Medicines</h3>
                  <button
                    id="btn-add-medicine"
                    type="button"
                    onClick={handleAddMedicine}
                    className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm min-h-[44px] rounded bg-surface-container-lowest text-primary border border-primary hover:bg-primary-container/40 font-label text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      add
                    </span>
                    <span>Add medicine</span>
                  </button>
                </div>

                <div id="medicines-list" className="flex flex-col gap-gutter-md">
                  {medicines.map((med, index) => {
                    const rowErr = fieldErrors.medicines?.[index] || {};
                    return (
                      <div
                        key={index}
                        className={`grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-start ${
                          index > 0 ? 'pt-gutter-md border-t border-outline-variant' : ''
                        }`}
                      >
                        <label className="sm:col-span-5 flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            Medicine name
                          </span>
                          <input
                            type="text"
                            value={med.name}
                            onChange={(e) => handleMedicineChange(index, 'name', e.target.value)}
                            placeholder="Medicine name"
                            aria-invalid={Boolean(rowErr.name)}
                            className={`w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-md text-on-surface focus:outline-none ${getInputBorderClass(
                              rowErr.name
                            )}`}
                          />
                          {rowErr.name && (
                            <span className="text-label-sm text-error">{rowErr.name}</span>
                          )}
                        </label>

                        <label className="sm:col-span-4 flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            Dosage
                          </span>
                          <input
                            type="text"
                            value={med.dosage}
                            onChange={(e) => handleMedicineChange(index, 'dosage', e.target.value)}
                            placeholder="Dosage"
                            aria-invalid={Boolean(rowErr.dosage)}
                            className={`w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-md text-on-surface focus:outline-none ${getInputBorderClass(
                              rowErr.dosage
                            )}`}
                          />
                          {rowErr.dosage && (
                            <span className="text-label-sm text-error">{rowErr.dosage}</span>
                          )}
                        </label>

                        <div className="sm:col-span-3 flex items-end gap-gutter-xs">
                          <label className="flex-1 flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-sm text-on-surface-variant">
                              Duration
                            </span>
                            <input
                              type="text"
                              value={med.duration}
                              onChange={(e) =>
                                handleMedicineChange(index, 'duration', e.target.value)
                              }
                              placeholder="Duration"
                              aria-invalid={Boolean(rowErr.duration)}
                              className={`w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-md text-on-surface focus:outline-none ${getInputBorderClass(
                                rowErr.duration
                              )}`}
                            />
                            {rowErr.duration && (
                              <span className="text-label-sm text-error">{rowErr.duration}</span>
                            )}
                          </label>

                          {medicines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMedicine(index)}
                              aria-label={`Remove medicine row ${index + 1}`}
                              className="inline-flex items-center justify-center w-10 h-[48px] rounded border border-outline-variant bg-surface-container-lowest text-error hover:bg-error-container hover:text-on-error-container shrink-0 transition-colors duration-state-change ease-state-change"
                            >
                              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Advice Text Area */}
              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Advice</span>
                <textarea
                  rows={2}
                  value={advice}
                  onChange={(e) => {
                    setAdvice(e.target.value);
                    if (saveSuccess) setSaveSuccess('');
                  }}
                  placeholder="Enter follow-up instructions or dietary advice"
                  className="w-full px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                />
              </label>

              {/* Form Actions */}
              <footer className="pt-gutter-sm border-t border-outline-variant flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-md">
                <button
                  type="submit"
                  disabled={submitting || !selectedAppointment}
                  className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>{submitting ? 'Saving prescription...' : 'Save prescription'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                >
                  <span>Cancel</span>
                </button>
              </footer>
            </form>
          </article>
        </section>
      </div>
    </DoctorLayout>
  );
}
