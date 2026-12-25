import { useNow } from '../hooks/useNow';
import type { Clock } from '../hooks/useNow';
import { useI18n } from '../i18n/context';
import { formatClockSeconds, formatLstSeconds } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { useSkyData } from '../skyData/context';
import './StationClock.css';

/** Looked at four times a second, so that no second is skipped when a timer comes late. */
const TICK_MS = 250;

interface StationClockProps {
  clock: Clock;
  /** Longitude of the station, degrees east. */
  lonDeg: number;
  tz: TimeZoneMode;
}

/** What the clocks at the station read right now: local sidereal time and the time of day. */
export function StationClock({ clock, lonDeg, tz }: StationClockProps) {
  const { t, format } = useI18n();
  const skyData = useSkyData();
  const now = useNow(TICK_MS, clock);
  return (
    <dl className="station-clock">
      <div>
        <dt>{t('topBar.lst')}</dt>
        <dd className="num" data-testid="clock-lst">
          {formatLstSeconds(skyData.siderealHoursAt(lonDeg, now))}
        </dd>
      </div>
      <div>
        <dt>{format.zone(tz, now)}</dt>
        <dd className="num" data-testid="clock-time">
          {formatClockSeconds(now, tz)}
        </dd>
      </div>
    </dl>
  );
}
