import { describe, expect, it } from 'vitest';
import { createAppsScriptHarness, TEST_PIN } from './appsScriptHarness';

const WRONG_PIN = '00000000';

function failTimes(h: ReturnType<typeof createAppsScriptHarness>, times: number) {
  let last = h.action('syncAll', {}, { pin: WRONG_PIN });
  for (let i = 1; i < times; i++) {
    last = h.action('syncAll', {}, { pin: WRONG_PIN });
  }
  return last;
}

describe('doPost — PIN com limite de tentativas', () => {
  it('PIN correto libera o acesso', () => {
    const h = createAppsScriptHarness();
    const res = h.action('ping');
    expect(res.ok).toBe(true);
    expect(res.companyName).toBe('CestaGestão');
  });

  it('PIN errado é recusado e informa as tentativas restantes', () => {
    const h = createAppsScriptHarness();
    const first = h.action('syncAll', {}, { pin: WRONG_PIN });
    expect(first.ok).toBe(false);
    expect(first.locked).toBeUndefined();
    expect(first.error).toContain('PIN inválido');
    expect(first.remainingAttempts).toBe(4);
    expect(first.data).toBeUndefined();

    const second = h.action('syncAll', {}, { pin: WRONG_PIN });
    expect(second.remainingAttempts).toBe(3);
  });

  it('PIN ausente conta como tentativa errada', () => {
    const h = createAppsScriptHarness();
    const res = h.action('syncAll', {}, { pin: null });
    expect(res.ok).toBe(false);
    expect(res.remainingAttempts).toBe(4);
  });

  it('5 erros bloqueiam por 5 minutos e nem o PIN correto passa durante o bloqueio', () => {
    const h = createAppsScriptHarness();
    const fifth = failTimes(h, 5);
    expect(fifth).toMatchObject({ ok: false, locked: true, retryAfterSeconds: 300 });
    expect(fifth.error).toBe('Muitas tentativas de PIN incorretas. Tente novamente em 5 minuto(s).');

    const locksBefore = h.lock.acquisitions;
    const correct = h.action('syncAll');
    expect(correct).toMatchObject({ ok: false, locked: true, retryAfterSeconds: 300 });
    expect(correct.data).toBeUndefined();
    // Durante o bloqueio o PIN nem é avaliado: nada de lock nem incremento
    expect(h.lock.acquisitions).toBe(locksBefore);

    h.clock.advanceSeconds(130);
    const later = h.action('syncAll');
    expect(later).toMatchObject({ locked: true, retryAfterSeconds: 170 });
    expect(later.error).toContain('3 minuto(s)');
  });

  it('após o bloqueio expirar, o PIN correto volta a funcionar e zera o contador', () => {
    const h = createAppsScriptHarness();
    failTimes(h, 5);
    h.clock.advanceMinutes(5);

    const res = h.action('syncAll');
    expect(res.ok).toBe(true);
    expect(h.cache.get('PIN_GUARD_STATE')).toBeNull();

    // Contador zerado: novo erro volta a ter 4 tentativas restantes
    const wrong = h.action('syncAll', {}, { pin: WRONG_PIN });
    expect(wrong.remainingAttempts).toBe(4);
  });

  it('cada falha após o bloqueio dobra o tempo até no máximo 60 minutos', () => {
    const h = createAppsScriptHarness();
    failTimes(h, 5);
    const expectedMinutes = [10, 20, 40, 60, 60];
    expectedMinutes.forEach((minutes) => {
      h.clock.advanceMinutes(61);
      const res = h.action('syncAll', {}, { pin: WRONG_PIN });
      expect(res).toMatchObject({ ok: false, locked: true, retryAfterSeconds: minutes * 60 });
    });
  });

  it('acerto antes do limite zera o contador de falhas', () => {
    const h = createAppsScriptHarness();
    failTimes(h, 4);
    expect(h.action('syncAll').ok).toBe(true);
    const res = failTimes(h, 4);
    expect(res.ok).toBe(false);
    expect(res.locked).toBeUndefined();
    expect(res.remainingAttempts).toBe(1);
  });

  it('falha concorrente que chega ao lock com bloqueio já ativo não incrementa nem estende o bloqueio', () => {
    const h = createAppsScriptHarness();
    const lockedUntil = h.clock.now() + 5 * 60 * 1000;
    h.cache.put('PIN_GUARD_STATE', JSON.stringify({ failures: 5, lockedUntil }), 21600);
    const res = h.run<{ ok: boolean; locked?: boolean }>('registerPinFailure_', h.cache);
    expect(res).toMatchObject({ ok: false, locked: true });
    expect(JSON.parse(h.cache.get('PIN_GUARD_STATE') as string)).toEqual({ failures: 5, lockedUntil });
  });

  it('estado corrompido no cache não trava o acesso', () => {
    const h = createAppsScriptHarness();
    h.cache.put('PIN_GUARD_STATE', 'não é json', 21600);
    expect(h.action('syncAll').ok).toBe(true);
    expect(h.cache.get('PIN_GUARD_STATE')).toBeNull();
  });

  it('o bloqueio é global e o estado persiste no CacheService com TTL de 6h', () => {
    const h = createAppsScriptHarness();
    failTimes(h, 2);
    const state = JSON.parse(h.cache.get('PIN_GUARD_STATE') as string);
    expect(state).toEqual({ failures: 2, lockedUntil: 0 });
    expect(h.cache.expiresAt('PIN_GUARD_STATE')).toBe(h.clock.now() + 6 * 60 * 60 * 1000);
  });

  it('APP_PIN ausente retorna erro de configuração (sem fallback para 1234)', () => {
    const h = createAppsScriptHarness({ scriptProperties: {} });
    for (const pin of ['1234', '', TEST_PIN]) {
      const res = h.action('syncAll', {}, { pin });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('APP_PIN não configurado');
      expect(res.error).toContain('setupPlanilha()');
    }
    // Erro de configuração não conta como tentativa
    expect(h.cache.get('PIN_GUARD_STATE')).toBeNull();
  });

  it('aceita PIN numérico e com espaços nas bordas', () => {
    const h = createAppsScriptHarness({ scriptProperties: { APP_PIN: '123456' } });
    expect(h.post({ action: 'ping', pin: 123456 }).ok).toBe(true);
    expect(h.post({ action: 'ping', pin: ' 123456 ' }).ok).toBe(true);
  });

  it('comparação de PIN em tempo constante continua correta', () => {
    const h = createAppsScriptHarness();
    expect(h.run('safeEqual_', '123456', '123456')).toBe(true);
    expect(h.run('safeEqual_', '123456', '123457')).toBe(false);
    expect(h.run('safeEqual_', '12345', '123456')).toBe(false);
    expect(h.run('safeEqual_', '1234560', '123456')).toBe(false);
    expect(h.run('safeEqual_', '', '1')).toBe(false);
  });
});

describe('setupPlanilha — APP_PIN inicial', () => {
  it('gera PIN aleatório de 8 dígitos quando não existe', () => {
    const h = createAppsScriptHarness({ scriptProperties: {} });
    h.run('setupPlanilha');
    const pin = h.properties.getProperty('APP_PIN');
    expect(pin).toMatch(/^\d{8}$/);
    expect(pin).not.toBe('12345678');
    expect(h.logs.some((l) => l.includes(pin as string) && l.includes('AVISO DE SEGURANÇA'))).toBe(true);

    // O PIN gerado funciona no doPost
    expect(h.action('ping', {}, { pin }).ok).toBe(true);
  });

  it('PINs gerados variam entre execuções', () => {
    const pins = new Set(
      Array.from({ length: 5 }, () => createAppsScriptHarness().run<string>('generateRandomPin_', 8))
    );
    expect(pins.size).toBeGreaterThan(1);
  });

  it('mantém PIN existente e avisa quando tem menos de 6 caracteres', () => {
    const h = createAppsScriptHarness({ scriptProperties: { APP_PIN: '1234' } });
    h.run('setupPlanilha');
    expect(h.properties.getProperty('APP_PIN')).toBe('1234');
    expect(h.logs.some((l) => l.includes('menos de 6 caracteres'))).toBe(true);
    expect(h.action('ping', {}, { pin: '1234' }).ok).toBe(true);
  });

  it('não avisa quando o PIN existente é forte', () => {
    const h = createAppsScriptHarness();
    h.run('setupPlanilha');
    expect(h.properties.getProperty('APP_PIN')).toBe(TEST_PIN);
    expect(h.logs.some((l) => l.includes('AVISO DE SEGURANÇA'))).toBe(false);
  });
});
