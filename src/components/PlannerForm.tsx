import { ArrowRight, Car, Flag, LoaderCircle } from 'lucide-react';
import type { Place } from '../types';
import { toLocalDateTimeInput } from '../lib/format';
import { PlaceField } from './PlaceField';
import { WingIcon } from './WingIcon';

type DepartureMode = 'now' | 'later';

type PlannerFormProps = {
  landing: Place | null;
  car: Place | null;
  pickup: Place | null;
  usePickup: boolean;
  onLandingChange: (place: Place | null) => void;
  onCarChange: (place: Place | null) => void;
  onPickupChange: (place: Place | null) => void;
  onUsePickupChange: (next: boolean) => void;
  departureMode: DepartureMode;
  onDepartureModeChange: (mode: DepartureMode) => void;
  departureTime: string;
  onDepartureTimeChange: (value: string) => void;
  loading: boolean;
  formError: string | null;
  onSubmit: () => void;
};

export function PlannerForm({
  landing,
  car,
  pickup,
  usePickup,
  onLandingChange,
  onCarChange,
  onPickupChange,
  onUsePickupChange,
  departureMode,
  onDepartureModeChange,
  departureTime,
  onDepartureTimeChange,
  loading,
  formError,
  onSubmit,
}: PlannerFormProps) {
  const missingMessage =
    !landing && !car
      ? 'Add both places to plan your way back.'
      : !landing
        ? 'Add where you landed to plan your way back.'
        : !car
          ? 'Add where your car is to plan your way back.'
          : null;
  const canSubmit = Boolean(landing && car) && !loading;
  const minTime = toLocalDateTimeInput(new Date());

  return (
    <section className="planner" aria-labelledby="planner-title">
      <div className="planner-head">
        <h2 id="planner-title">Plan your way back</h2>
        <span className="planner-note">Times are local</span>
      </div>

      <div className="place-fields">
        <PlaceField
          id="landing-field"
          label="I landed at"
          tone="landing"
          icon={<WingIcon size={22} color="#122826" lineColor="#122826" />}
          value={landing}
          onChange={onLandingChange}
          placeholder="Search or use your location"
        />
        <PlaceField
          id="car-field"
          label="My car is at"
          tone="car"
          icon={<Car size={18} strokeWidth={2.3} />}
          value={car}
          onChange={onCarChange}
          placeholder="Search for your car park"
          aside="Saved for next time"
        />
        <PlaceField
          id="pickup-field"
          label="Alternative return location"
          tone="pickup"
          icon={<Flag size={17} strokeWidth={2.3} />}
          value={pickup}
          onChange={onPickupChange}
          placeholder="Search for a station or place (optional)"
          aside="Optional"
          toggle={{
            checked: usePickup,
            onCheckedChange: onUsePickupChange,
            label: 'Use alternative return location',
          }}
          dimmed={Boolean(pickup) && !usePickup}
        />
      </div>

      <div className="when-row">
        <span className="when-label" id="when-label">
          When are you leaving?
        </span>
        <div className="time-controls" role="group" aria-labelledby="when-label">
          <div className="segment">
            <button
              type="button"
              aria-pressed={departureMode === 'now'}
              onClick={() => onDepartureModeChange('now')}
            >
              Leaving now
            </button>
            <button
              type="button"
              aria-pressed={departureMode === 'later'}
              onClick={() => onDepartureModeChange('later')}
            >
              Pick a time
            </button>
          </div>
          {departureMode === 'later' ? (
            <input
              type="datetime-local"
              className="datetime-input"
              aria-label="Departure date and time"
              value={departureTime}
              min={minTime}
              onChange={(event) => onDepartureTimeChange(event.target.value)}
            />
          ) : null}
        </div>
      </div>

      <p className={`planner-hint${formError ? ' is-error' : ''}`} role={formError ? 'alert' : undefined}>
        {formError ?? missingMessage ?? 'Taxi, bus, train and walking options in one place.'}
      </p>

      <button
        type="button"
        className="cta-button"
        onClick={onSubmit}
        disabled={!canSubmit}
        aria-busy={loading}
      >
        <span>{loading ? 'Finding routes…' : 'Find my way back'}</span>
        <span className="cta-icon" aria-hidden="true">
          {loading ? <LoaderCircle size={19} className="spin" /> : <ArrowRight size={19} strokeWidth={2.4} />}
        </span>
      </button>
    </section>
  );
}
