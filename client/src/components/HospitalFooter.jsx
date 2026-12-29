import HOSPITAL from '../config/hospital';

/**
 * Shared hospital footer displaying only configured (non-empty) details from src/config/hospital.js.
 */
export default function HospitalFooter({ compact = false }) {
  const address = HOSPITAL.address.trim();
  const phone = HOSPITAL.phone.trim();
  const emergencyPhone = HOSPITAL.emergencyPhone.trim();
  const opdTimings = HOSPITAL.opdTimings.trim();
  const email = HOSPITAL.email.trim();
  const website = HOSPITAL.website.trim();
  const mapsUrl = HOSPITAL.mapsUrl.trim();

  const hasContactDetails = Boolean(
    address || phone || emergencyPhone || opdTimings || email || website || mapsUrl
  );

  if (compact && !hasContactDetails) {
    return (
      <footer className="w-full text-center text-label-sm text-on-surface-variant pt-gutter-xs">
        <span>{HOSPITAL.name}</span>
      </footer>
    );
  }

  return (
    <footer
      className={
        compact
          ? 'w-full border-t border-outline-variant/70 pt-gutter-md text-center flex flex-col items-center gap-gutter-xs text-label-sm text-on-surface-variant'
          : 'border-t border-outline-variant bg-surface-container-lowest mt-gutter-xl'
      }
    >
      <div
        className={
          compact
            ? 'flex flex-col items-center gap-gutter-xs'
            : 'max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col gap-gutter-sm'
        }
      >
        <div
          className={
            compact
              ? 'flex flex-col items-center gap-gutter-xs'
              : 'flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-sm'
          }
        >
          {!compact && (
            <p className="font-body text-body-md text-on-surface-variant">
              Need assistance? Visit the Main Reception Desk.
            </p>
          )}
          <span className="font-label text-label-md text-on-surface-variant">{HOSPITAL.name}</span>
        </div>

        {hasContactDetails && (
          <div
            className={`flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs text-label-sm text-on-surface-variant ${
              compact ? 'justify-center' : 'justify-start'
            }`}
          >
            {address && (
              <span className="inline-flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  location_on
                </span>
                <span>{address}</span>
              </span>
            )}
            {opdTimings && (
              <span className="inline-flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  schedule
                </span>
                <span>OPD: {opdTimings}</span>
              </span>
            )}
            {phone && (
              <a
                href={`tel:${phone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1 hover:text-primary underline-offset-2 hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  call
                </span>
                <span>Phone: {phone}</span>
              </a>
            )}
            {emergencyPhone && (
              <a
                href={`tel:${emergencyPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1 text-error font-semibold hover:underline underline-offset-2"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  emergency
                </span>
                <span>Emergency: {emergencyPhone}</span>
              </a>
            )}
            {email && (
              <a
                href={`mailto:${email}`}
                className="inline-flex items-center gap-1 hover:text-primary underline-offset-2 hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  mail
                </span>
                <span>{email}</span>
              </a>
            )}
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-primary underline-offset-2 hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  language
                </span>
                <span>Website</span>
              </a>
            )}
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary font-semibold hover:underline underline-offset-2"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  directions
                </span>
                <span>Get Directions</span>
              </a>
            )}
          </div>
        )}
      </div>
    </footer>
  );
}
