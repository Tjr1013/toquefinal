export type ClockState = 'not_started' | 'working' | 'on_break' | 'closed';
export type ClockAction = 'clock_in' | 'break_start' | 'break_end' | 'clock_out';

export interface ClockDayState {
  state: ClockState;
  firstEntryAt: string;
  breakStartedAt: string;
  lastWorkStartedAt: string;
  closedAt: string;
  workedSeconds: number;
  breakSeconds: number;
}

export interface ClockTransition {
  day: ClockDayState;
  workedDeltaSeconds: number;
  breakDeltaSeconds: number;
}

const MAX_CONTINUOUS_INTERVAL_SECONDS = 18 * 60 * 60;

function elapsedSeconds(startedAt: string, endedAt: string): number {
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error('Horário inválido para esta marcação.');
  }
  const seconds = Math.floor((end - start) / 1000);
  if (seconds > MAX_CONTINUOUS_INTERVAL_SECONDS) {
    throw new Error('Intervalo sem marcação superior a 18 horas; solicite correção à proprietária.');
  }
  return seconds;
}

export function applyClockAction(
  current: ClockDayState | null,
  action: ClockAction,
  occurredAt: string
): ClockTransition {
  if (!Number.isFinite(Date.parse(occurredAt))) {
    throw new Error('Horário de marcação inválido.');
  }

  if (action === 'clock_in') {
    if (current) throw new Error('Já existe um registro de ponto para hoje.');
    return {
      day: {
        state: 'working',
        firstEntryAt: occurredAt,
        breakStartedAt: '',
        lastWorkStartedAt: occurredAt,
        closedAt: '',
        workedSeconds: 0,
        breakSeconds: 0,
      },
      workedDeltaSeconds: 0,
      breakDeltaSeconds: 0,
    };
  }

  if (!current) throw new Error('Registre a entrada antes de continuar.');

  if (action === 'break_start') {
    if (current.state !== 'working') throw new Error('Só é possível iniciar um intervalo durante a jornada.');
    const workedDeltaSeconds = elapsedSeconds(current.lastWorkStartedAt, occurredAt);
    return {
      day: {
        ...current,
        state: 'on_break',
        breakStartedAt: occurredAt,
        lastWorkStartedAt: '',
        workedSeconds: current.workedSeconds + workedDeltaSeconds,
      },
      workedDeltaSeconds,
      breakDeltaSeconds: 0,
    };
  }

  if (action === 'break_end') {
    if (current.state !== 'on_break') throw new Error('Não há intervalo em andamento para encerrar.');
    const breakDeltaSeconds = elapsedSeconds(current.breakStartedAt, occurredAt);
    return {
      day: {
        ...current,
        state: 'working',
        breakStartedAt: '',
        lastWorkStartedAt: occurredAt,
        breakSeconds: current.breakSeconds + breakDeltaSeconds,
      },
      workedDeltaSeconds: 0,
      breakDeltaSeconds,
    };
  }

  if (current.state !== 'working') {
    throw new Error('Encerre o intervalo antes de registrar a saída.');
  }
  const workedDeltaSeconds = elapsedSeconds(current.lastWorkStartedAt, occurredAt);
  return {
    day: {
      ...current,
      state: 'closed',
      lastWorkStartedAt: '',
      closedAt: occurredAt,
      workedSeconds: current.workedSeconds + workedDeltaSeconds,
    },
    workedDeltaSeconds,
    breakDeltaSeconds: 0,
  };
}
