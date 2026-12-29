import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import HOSPITAL from '../config/hospital';
import { formatDisplayDate } from './dateUtils';
import { formatDateTimeTo12h } from './time';

const PAGE_BOTTOM_Y = 272;

function drawHospitalHeaderBadge(doc, x, y, size) {
  // White rounded square badge inside the teal header banner
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x, y, size, size, 3.2, 3.2, 'F');

  // Medical cross in primary teal #0F766E
  doc.setFillColor(15, 118, 110);
  const crossArmW = size * 0.16;
  const crossLen = size * 0.46;
  const centerX = x + size / 2;
  const centerY = y + size * 0.37;
  doc.roundedRect(centerX - crossArmW / 2, centerY - crossLen / 2, crossArmW, crossLen, 0.8, 0.8, 'F');
  doc.roundedRect(centerX - crossLen / 2, centerY - crossArmW / 2, crossLen, crossArmW, 0.8, 0.8, 'F');

  // Queue progression dots + token pill at bottom of badge
  const rowY = y + size * 0.76;
  doc.circle(x + size * 0.28, rowY, size * 0.05, 'F');
  doc.circle(x + size * 0.44, rowY, size * 0.055, 'F');
  doc.roundedRect(x + size * 0.56, rowY - size * 0.065, size * 0.24, size * 0.13, 0.9, 0.9, 'F');
}

function ensureSpace(doc, currentY, requiredHeight = 16) {
  if (currentY + requiredHeight > PAGE_BOTTOM_Y) {
    doc.addPage();
    return 20;
  }
  return currentY;
}

function drawTextSection(doc, startY, heading, bodyText) {
  const cleaned = String(bodyText || '').trim();
  if (!cleaned) return startY;

  let y = ensureSpace(doc, startY, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 118, 110);
  doc.text(heading, 14, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);

  const wrappedLines = doc.splitTextToSize(cleaned, 182);
  for (const line of wrappedLines) {
    y = ensureSpace(doc, y, 7);
    doc.text(line, 14, y);
    y += 5.8;
  }

  return y + 6;
}

/**
 * Generate and download a real prescription PDF from Supabase report, token, and user records
 * using jsPDF + jspdf-autotable.
 */
export function downloadReportPdf(report, patientUser) {
  if (!report) {
    throw new Error('Missing consultation report data.');
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const rawDate =
    report.token?.appointmentDate ||
    report.token?.date ||
    (report.createdAt ? String(report.createdAt).slice(0, 10) : '');
  const formattedDate = rawDate ? formatDisplayDate(rawDate) : '';
  const consultationTime = report.createdAt ? formatDateTimeTo12h(report.createdAt) : '';

  const patientName = String(patientUser?.name || report.patient?.name || '').trim();
  const doctorName = String(report.doctor?.name || '').trim();
  const doctorQualification = String(report.doctor?.qualification || '').trim();
  const department = String(report.token?.department || report.doctor?.department || '').trim();
  const rawTokenNumber = report.token?.tokenNumber;
  const tokenNumberStr =
    rawTokenNumber !== undefined && rawTokenNumber !== null && String(rawTokenNumber).trim() !== ''
      ? String(rawTokenNumber).trim()
      : '';

  // Header Banner with Hospital Vector Badge & Title
  doc.setFillColor(15, 118, 110); // #0F766E
  doc.rect(0, 0, 210, 34, 'F');
  drawHospitalHeaderBadge(doc, 14, 7, 20);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(HOSPITAL.name, 39, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('Official Prescription & Consultation Summary', 39, 22);
  const contactLine = [HOSPITAL.address.trim(), HOSPITAL.phone.trim()].filter(Boolean).join(' • ');
  if (contactLine) {
    doc.setFontSize(8.5);
    doc.text(contactLine, 39, 28);
  }

  // Patient & Consultation Metadata (skip empty fields cleanly)
  let y = 46;
  const metaRows = [];
  if (patientName) metaRows.push(['Patient Name:', patientName]);
  if (doctorName) {
    const doctorDisplay = doctorQualification
      ? `${doctorName} (${doctorQualification})`
      : doctorName;
    metaRows.push(['Doctor:', doctorDisplay]);
  }
  if (department) metaRows.push(['Department:', department]);
  if (formattedDate) {
    metaRows.push([
      'Appointment Date:',
      rawDate && formattedDate !== rawDate ? `${formattedDate} (${rawDate})` : formattedDate,
    ]);
  }
  if (consultationTime && consultationTime !== 'Not set') {
    metaRows.push(['Consultation Time:', consultationTime]);
  }
  if (tokenNumberStr) metaRows.push(['Token Number:', `#${tokenNumberStr}`]);

  doc.setFontSize(10.5);
  for (const [label, value] of metaRows) {
    y = ensureSpace(doc, y, 8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(label, 14, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const valLines = doc.splitTextToSize(String(value), 134);
    doc.text(valLines, 58, y);
    y += Math.max(valLines.length * 5.5, 6.8);
  }

  // Subtle Section Divider
  y += 2;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, 196, y);
  y += 9;

  // Diagnosis / Consultation Notes (skip if empty)
  y = drawTextSection(doc, y, 'Diagnosis / Consultation Notes', report.notes);

  // Medicines Table via jspdf-autotable (skip if empty)
  const medicines = Array.isArray(report.medicines)
    ? report.medicines.filter((m) => m && String(m.name || '').trim())
    : [];

  if (medicines.length > 0) {
    y = ensureSpace(doc, y, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 118, 110);
    doc.text('Prescribed Medicines', 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, top: 18, bottom: 24 },
      head: [['Medicine Name', 'Dosage', 'Duration']],
      body: medicines.map((med) => [
        String(med.name || '').trim(),
        String(med.dosage || '').trim() || '-',
        String(med.duration || '').trim() || '-',
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 10,
      },
      bodyStyles: {
        textColor: [15, 23, 42],
        fontSize: 10,
        cellPadding: 3,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });

    const tableEndY = doc.lastAutoTable?.finalY || doc.getLastAutoTable?.()?.finalY;
    y = (typeof tableEndY === 'number' ? tableEndY : y + 18) + 9;
  }

  // Advice (skip if empty)
  drawTextSection(doc, y, 'Advice', report.advice);

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 279, 196, 279);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generated by ${HOSPITAL.name}. This is a computer-generated prescription.`,
      14,
      285
    );
    doc.text(`Page ${page} of ${totalPages}`, 196, 285, { align: 'right' });
  }

  const safeHospitalPrefix = HOSPITAL.shortName.replace(/[^a-zA-Z0-9_-]/g, '') || 'Hospital';
  const safeToken = tokenNumberStr ? tokenNumberStr.replace(/[^a-zA-Z0-9_-]/g, '') : 'report';
  const safeDate = String(rawDate || 'date').replace(/[^0-9-]/g, '') || 'date';
  doc.save(`${safeHospitalPrefix}_Prescription_${safeToken}_${safeDate}.pdf`);
}
