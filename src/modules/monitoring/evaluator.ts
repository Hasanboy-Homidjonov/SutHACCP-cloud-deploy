export type EvalStatus = 'NORMAL' | 'WARNING' | 'CRITICAL' | 'NO_DATA';

export interface ControlPointLimits {
  critical_min: number | string | null;
  critical_max: number | string | null;
  warning_min: number | string | null;
  warning_max: number | string | null;
  unit: string;
}

function toNum(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function evaluateReadingAgainstLimits(
  value: number | null | undefined,
  limits: ControlPointLimits | null | undefined
): { status: EvalStatus; limitText: string } {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return { status: 'NO_DATA', limitText: '' };
  }
  if (!limits) {
    return { status: 'NORMAL', limitText: 'Limit biriktirilmagan' };
  }

  const cMin = toNum(limits.critical_min);
  const cMax = toNum(limits.critical_max);
  const wMin = toNum(limits.warning_min);
  const wMax = toNum(limits.warning_max);

  const parts: string[] = [];
  if (cMin !== null && cMax !== null) {
    parts.push(`${cMin} .. ${cMax} ${limits.unit}`);
  } else if (cMin !== null) {
    parts.push(`>= ${cMin} ${limits.unit}`);
  } else if (cMax !== null) {
    parts.push(`<= ${cMax} ${limits.unit}`);
  }
  const limitText = parts.join(' ');

  if ((cMin !== null && value < cMin) || (cMax !== null && value > cMax)) {
    return { status: 'CRITICAL', limitText };
  }
  if ((wMin !== null && value < wMin) || (wMax !== null && value > wMax)) {
    return { status: 'WARNING', limitText };
  }
  return { status: 'NORMAL', limitText };
}
