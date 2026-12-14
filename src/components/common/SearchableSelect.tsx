import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Search, ChevronDown, X, Check } from 'lucide-react';

export interface SearchableSelectGroup {
  label: string;
  options: string[];
}

interface SearchableSelectProps {
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  placeholder?: string;
  groups?: SearchableSelectGroup[];
  options?: string[];
  className?: string;
  dropdownMinWidth?: number;
  ariaLabel?: string;
}

interface FlatItem {
  value: string;
  label: string;
  group?: string;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return text;

  const escaped = tokens
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length);
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const isMatch = tokens.some(t => part.toLowerCase() === t);
    if (isMatch) {
      return (
        <span key={idx} className="bg-blue-100 text-blue-900 font-bold rounded-[2px] px-0.5">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  onChange,
  allLabel,
  placeholder = 'Ketik untuk mencari...',
  groups,
  options,
  className = '',
  dropdownMinWidth = 260,
  ariaLabel
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUpward: boolean }>({
    top: 0,
    left: 0,
    width: dropdownMinWidth,
    openUpward: false
  });

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Normalize all options into groups (or single unnamed group)
  const normalizedGroups = useMemo<SearchableSelectGroup[]>(() => {
    if (groups && groups.length > 0) {
      return groups
        .map(g => ({
          label: g.label,
          options: Array.from(new Set(g.options.filter(Boolean)))
        }))
        .filter(g => g.options.length > 0);
    }
    if (options && options.length > 0) {
      return [{ label: '', options: Array.from(new Set(options.filter(Boolean))) }];
    }
    return [];
  }, [groups, options]);

  const totalCount = useMemo(
    () => normalizedGroups.reduce((acc, g) => acc + g.options.length, 0),
    [normalizedGroups]
  );

  // Filter options using multi-token case-insensitive substring matching
  const filteredGroups = useMemo<SearchableSelectGroup[]>(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    if (tokens.length === 0) return normalizedGroups;

    return normalizedGroups
      .map(g => ({
        label: g.label,
        options: g.options.filter(opt => {
          const combined = `${opt} ${g.label}`.toLowerCase();
          return tokens.every(tok => combined.includes(tok));
        })
      }))
      .filter(g => g.options.length > 0);
  }, [normalizedGroups, query]);

  // Flat list of selectable items for keyboard navigation
  const flatItems = useMemo<FlatItem[]>(() => {
    const list: FlatItem[] = [];
    const q = query.trim().toLowerCase();
    if (!q || allLabel.toLowerCase().includes(q)) {
      list.push({ value: 'all', label: allLabel });
    }
    filteredGroups.forEach(g => {
      g.options.forEach(opt => {
        list.push({ value: opt, label: opt, group: g.label });
      });
    });
    return list;
  }, [filteredGroups, query, allLabel]);

  const matchedCount = useMemo(
    () => filteredGroups.reduce((acc, g) => acc + g.options.length, 0),
    [filteredGroups]
  );

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(viewportW - 16, Math.max(rect.width, dropdownMinWidth));
    let left = rect.left;
    if (left + width > viewportW - 8) {
      left = Math.max(8, viewportW - width - 8);
    }
    const spaceBelow = viewportH - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > 260;
    const top = openUpward ? rect.top - 4 : rect.bottom + 4;
    setCoords({ top, left, width, openUpward });
  }, [dropdownMinWidth]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleScrollOrResize = () => updatePosition();
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, updatePosition]);

  // Reset active highlight when query changes or dropdown opens
  useEffect(() => {
    if (isOpen) {
      const selectedIdx = flatItems.findIndex(item => item.value === value);
      setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    } else {
      setQuery('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, query]);

  // Keep active item visible when using arrow keys
  useEffect(() => {
    if (!isOpen) return;
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex(prev => (prev + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex(prev => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flatItems[activeIndex]) {
        handleSelect(flatItems[activeIndex].value);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const isFiltered = value !== 'all' && value !== '';
  const displayLabel = isFiltered ? value : allLabel;

  let renderFlatCursor = 0;

  return (
    <div ref={triggerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel || allLabel}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-1.5 text-xs rounded-lg px-2.5 py-1.5 border text-left transition-colors cursor-pointer focus:outline-hidden focus:ring-1 focus:ring-blue-500 ${
          isOpen
            ? 'bg-white border-blue-500 ring-1 ring-blue-500/30 text-slate-900'
            : isFiltered
              ? 'bg-blue-50/70 border-blue-300 text-blue-900 font-semibold'
              : 'bg-white border-slate-300 text-slate-800 hover:border-slate-400'
        }`}
        title={displayLabel}
      >
        <span className="truncate flex-1">{displayLabel}</span>
        <span className="flex items-center gap-0.5 shrink-0">
          {isFiltered && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Reset filter"
              title={`Reset ke ${allLabel}`}
              onClick={e => {
                e.stopPropagation();
                onChange('all');
              }}
              className="p-0.5 rounded hover:bg-blue-200/70 text-blue-700 transition-colors"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? 'rotate-180 text-blue-600' : ''}`}
          />
        </span>
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUpward ? 'translateY(-100%)' : undefined
            }}
            className="z-[9999] bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col"
          >
            {/* Search Box */}
            <div className="p-2 border-b border-slate-100 bg-slate-50/80">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={placeholder}
                  className="w-full text-xs bg-white border border-slate-300 rounded-lg pl-8 pr-7 py-1.5 text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="absolute right-2 p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="mt-1 flex items-center justify-between px-0.5 text-[10px] text-slate-500">
                <span>
                  {query.trim()
                    ? `${matchedCount} saran cocok dari ${totalCount}`
                    : `${totalCount} pilihan tersedia`}
                </span>
                <span className="hidden sm:inline text-slate-400">↑↓ pilih &bull; Enter</span>
              </div>
            </div>

            {/* Suggestions List */}
            <div className="max-h-64 overflow-y-auto py-1">
              {/* "All" Option */}
              {(!query.trim() || allLabel.toLowerCase().includes(query.trim().toLowerCase())) && (() => {
                const idx = renderFlatCursor++;
                const isSelected = value === 'all';
                const isActive = idx === activeIndex;
                return (
                  <button
                    key="__all__"
                    ref={el => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect('all')}
                    className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-900'
                        : isSelected
                          ? 'bg-slate-50 text-blue-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-semibold truncate">{allLabel}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })()}

              {/* Grouped or Flat Suggestions */}
              {filteredGroups.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-slate-400">
                  Tidak ada saran cocok untuk <span className="font-semibold text-slate-600">"{query}"</span>
                </div>
              ) : (
                filteredGroups.map((group, gIdx) => (
                  <div key={group.label || `group-${gIdx}`}>
                    {group.label && normalizedGroups.length > 1 && (
                      <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-white sticky top-0 border-t border-slate-100 first:border-t-0">
                        {group.label}
                      </div>
                    )}
                    {group.options.map(opt => {
                      const idx = renderFlatCursor++;
                      const isSelected = value === opt;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`${group.label}-${opt}`}
                          ref={el => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(opt)}
                          className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-blue-50 text-blue-900'
                              : isSelected
                                ? 'bg-blue-50/40 text-blue-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{renderHighlightedText(opt, query)}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
