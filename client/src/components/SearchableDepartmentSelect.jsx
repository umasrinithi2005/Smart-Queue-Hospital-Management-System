import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { DEPARTMENTS } from '../constants/departments';

/**
 * Mobile-friendly searchable department dropdown (supports all 18 departments sorted alphabetically).
 * Wraps long names (e.g. "Obstetrics & Gynaecology") without horizontal overflow on 390px screens.
 */
export default function SearchableDepartmentSelect({
  id = 'department-filter',
  value = '',
  onChange,
  placeholder = 'All / Select a department',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const listboxId = useId();

  const filteredDepartments = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    if (!query) return DEPARTMENTS;
    return DEPARTMENTS.filter((dept) => dept.toLowerCase().includes(query));
  }, [filterText]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const frame = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [isOpen]);

  const handleSelect = (dept) => {
    setIsOpen(false);
    setFilterText('');
    onChange(dept);
  };

  const handleClear = (event) => {
    event.stopPropagation();
    setFilterText('');
    onChange('');
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-left text-body-md text-on-surface flex items-center justify-between gap-2 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
      >
        <span className={`min-w-0 flex-1 break-words leading-snug ${value ? 'text-on-surface font-medium' : 'text-outline'}`}>
          {value || placeholder}
        </span>

        <span className="inline-flex items-center gap-1 shrink-0">
          {value && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selected department"
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleClear(e);
                }
              }}
              className="inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </span>
          )}
          <span
            className="material-symbols-outlined text-[20px] text-on-surface-variant"
            aria-hidden="true"
          >
            {isOpen ? 'expand_less' : 'expand_more'}
          </span>
        </span>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1 z-30 rounded border border-outline-variant bg-surface-container-lowest shadow-lg overflow-hidden">
          <div className="p-2 border-b border-outline-variant bg-surface-container-low">
            <div className="relative flex items-center">
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[18px] absolute left-2.5 text-outline pointer-events-none"
              >
                search
              </span>
              <input
                ref={searchInputRef}
                id={`${id}-search`}
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Type to filter departments..."
                aria-label="Filter departments"
                className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  aria-label="Clear filter text"
                  className="absolute right-1.5 inline-flex items-center justify-center w-7 h-7 rounded-full text-on-surface-variant hover:bg-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Hospital departments"
            className="max-h-60 overflow-y-auto py-1 divide-y divide-outline-variant/40"
          >
            {!filterText.trim() && (
              <li role="option" aria-selected={!value}>
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className={`w-full min-h-[44px] px-gutter-md py-2 text-left text-body-md flex items-center justify-between gap-2 transition-colors ${
                    !value
                      ? 'bg-primary-container/35 text-on-primary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  <span>{placeholder}</span>
                  {!value && (
                    <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">
                      check
                    </span>
                  )}
                </button>
              </li>
            )}

            {filteredDepartments.length === 0 ? (
              <li className="px-gutter-md py-3 text-body-md text-on-surface-variant">
                No matching department
              </li>
            ) : (
              filteredDepartments.map((dept) => {
                const isSelected = value === dept;
                return (
                  <li key={dept} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => handleSelect(dept)}
                      className={`w-full min-h-[44px] px-gutter-md py-2 text-left text-body-md flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-primary-container/40 text-on-primary-container font-semibold'
                          : 'text-on-surface hover:bg-surface-container-low'
                      }`}
                    >
                      <span className="min-w-0 flex-1 break-words leading-snug">{dept}</span>
                      {isSelected && (
                        <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">
                          check
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
