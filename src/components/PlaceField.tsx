import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, LoaderCircle, LocateFixed, MapPin } from 'lucide-react';
import type { Place } from '../types';
import { reverseGeocode, searchPlaces } from '../services/photon';

type PlaceFieldProps = {
  id: string;
  label: string;
  tone: 'landing' | 'car' | 'pickup';
  icon: ReactNode;
  value: Place | null;
  onChange: (place: Place | null) => void;
  placeholder: string;
  aside?: string;
  /** Optional on/off switch shown beside the label once a place is set. */
  toggle?: { checked: boolean; onCheckedChange: (next: boolean) => void; label: string };
  dimmed?: boolean;
};

type SearchState = 'idle' | 'searching' | 'done' | 'empty' | 'error';

function resultDetail(place: Place): string {
  if (place.label.startsWith(place.name)) {
    return place.label.slice(place.name.length).replace(/^,\s*/, '');
  }
  return place.label;
}

export function PlaceField({ id, label, tone, icon, value, onChange, placeholder, aside, toggle, dimmed }: PlaceFieldProps) {
  const [query, setQuery] = useState(value?.label ?? '');
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchState, setSearchState] = useState<SearchState>('idle');
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reflect a place chosen from outside (example, saved car, GPS, parent reset).
  useEffect(() => {
    if (!value) return;
    setQuery(value.label);
    setResults([]);
    setOpen(false);
    setActiveIndex(-1);
    setSearchState('idle');
    setGeoError(null);
  }, [value]);

  // Search only after typing stops. Selecting a place sets `value`, which stops this effect.
  useEffect(() => {
    if (value) return;
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      setSearchState('idle');
      return;
    }

    const controller = new AbortController();
    let active = true;

    const timer = window.setTimeout(async () => {
      setSearchState('searching');
      setResults([]);
      setOpen(true);
      setActiveIndex(-1);
      try {
        const places = await searchPlaces(trimmed, controller.signal);
        if (!active) return;
        setResults(places);
        setSearchState(places.length > 0 ? 'done' : 'empty');
      } catch (error) {
        if (!active || (error instanceof DOMException && error.name === 'AbortError')) return;
        setResults([]);
        setSearchState('error');
      }
    }, 320);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, value]);

  const trimmedQuery = query.trim();
  const showPopover = open && !value && trimmedQuery.length >= 3 && searchState !== 'idle';
  const listId = `${id}-listbox`;

  const selectPlace = (place: Place) => {
    setQuery(place.label);
    setResults([]);
    setOpen(false);
    setActiveIndex(-1);
    setSearchState('idle');
    setGeoError(null);
    onChange(place);
  };

  const handleInput = (next: string) => {
    setQuery(next);
    setGeoError(null);
    if (value) onChange(null);
    if (next.trim().length < 3) {
      setResults([]);
      setSearchState('idle');
      setOpen(false);
      setActiveIndex(-1);
    } else {
      setOpen(true);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (results.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    } else if (event.key === 'Enter') {
      if (showPopover && results.length > 0) {
        event.preventDefault();
        const chosen = results[activeIndex >= 0 && activeIndex < results.length ? activeIndex : 0];
        selectPlace(chosen);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleLocate = () => {
    if (!('geolocation' in navigator)) {
      setGeoError('Location is not available in this browser. Search for the place instead.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const place = await reverseGeocode(position.coords.latitude, position.coords.longitude);
        if (!mountedRef.current) return;
        setLocating(false);
        selectPlace(place);
      },
      (error) => {
        if (!mountedRef.current) return;
        setLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError('Location access is blocked. Search for the place instead.');
        } else if (error.code === error.TIMEOUT) {
          setGeoError('Finding your location took too long. Try again or search instead.');
        } else {
          setGeoError('Your location is not available right now. Search for the place instead.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };

  return (
    <div className={`place-field${dimmed ? ' is-off' : ''}`} onBlur={handleBlur}>
      <div className={`place-row place-row--${tone}`}>
        <span className={`place-token place-token--${tone}`} aria-hidden="true">
          {icon}
        </span>
        <div className="place-control">
          <div className="place-label-row">
            <label className="place-label" htmlFor={id}>
              {label}
            </label>
            {value && toggle ? (
              <button
                type="button"
                className="place-toggle"
                role="switch"
                aria-checked={toggle.checked}
                aria-label={toggle.label}
                onClick={() => toggle.onCheckedChange(!toggle.checked)}
              >
                <span className="place-toggle-track" aria-hidden="true">
                  <span className="place-toggle-thumb" />
                </span>
                <span>{toggle.checked ? 'On' : 'Off'}</span>
              </button>
            ) : value && aside ? (
              <span className="place-aside">{aside}</span>
            ) : null}
          </div>

          <div className={`place-input-wrap${value ? ' has-value' : ''}`}>
            <input
              id={id}
              className="place-input"
              type="text"
              value={query}
              onChange={(event) => handleInput(event.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                if (!value && results.length > 0) setOpen(true);
              }}
              placeholder={placeholder}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showPopover}
              aria-controls={listId}
              aria-activedescendant={activeIndex >= 0 && showPopover ? `${id}-option-${activeIndex}` : undefined}
              aria-invalid={geoError ? true : undefined}
              aria-describedby={geoError ? `${id}-error` : undefined}
            />
            {value ? (
              <span className="place-check" aria-hidden="true">
                <Check size={13} strokeWidth={3} />
              </span>
            ) : null}
            <button
              type="button"
              className="locate-button"
              onClick={handleLocate}
              disabled={locating}
              aria-label={
                tone === 'landing'
                  ? 'Use my current location as my landing spot'
                  : tone === 'car'
                    ? 'Use my current location for my car'
                    : 'Use my current location for the pickup point'
              }
              title="Use my current location"
            >
              {locating ? (
                <LoaderCircle size={18} className="spin" aria-hidden="true" />
              ) : (
                <LocateFixed size={18} aria-hidden="true" />
              )}
            </button>
          </div>

          {geoError ? (
            <p className="field-error" id={`${id}-error`} role="alert">
              {geoError}
            </p>
          ) : null}

          {showPopover ? (
            <div className="search-popover">
              {searchState === 'searching' ? (
                <p className="search-status">
                  <LoaderCircle size={15} className="spin" aria-hidden="true" /> Searching…
                </p>
              ) : null}
              {searchState === 'empty' ? (
                <p className="search-status">No places found. Try a town, postcode or landmark.</p>
              ) : null}
              {searchState === 'error' ? (
                <p className="search-status search-status--error">
                  Place search is not available right now. Try again in a moment.
                </p>
              ) : null}
              {results.length > 0 ? (
                <ul className="search-list" id={listId} role="listbox" aria-label={`Search results for ${label.toLowerCase()}`}>
                  {results.map((place, index) => {
                    const detail = resultDetail(place);
                    return (
                      <li key={place.id} role="option" aria-selected={index === activeIndex} id={`${id}-option-${index}`}>
                        <button
                          type="button"
                          className={`search-option${index === activeIndex ? ' is-active' : ''}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectPlace(place)}
                          onMouseEnter={() => setActiveIndex(index)}
                          tabIndex={-1}
                        >
                          <MapPin size={16} className="search-option-icon" aria-hidden="true" />
                          <span className="search-option-text">
                            <span className="search-option-name">{place.name}</span>
                            {detail ? <span className="search-option-detail">{detail}</span> : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
