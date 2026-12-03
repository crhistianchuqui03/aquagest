import { canTransition, INCIDENT_TRANSITIONS } from '@aquagest/shared';
import { apiFetch, applySession } from './api';
import { checkPhotos, MAX_PHOTO_BYTES } from './incidents';

const photo = (name: string, type = 'image/jpeg', size = 1000) =>
  new File([new Uint8Array(size)], name, { type });

describe('checkPhotos', () => {
  it('acepta hasta 3 fotos JPG, PNG o WebP', () => {
    const { files, problem } = checkPhotos(
      [],
      [photo('a.jpg'), photo('b.png', 'image/png'), photo('c.webp', 'image/webp')],
    );
    expect(files).toHaveLength(3);
    expect(problem).toBeNull();
  });

  it('avisa al pasar de 3 fotos y conserva las anteriores', () => {
    const current = [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')];
    const { files, problem } = checkPhotos(current, [photo('d.jpg')]);
    expect(files).toHaveLength(3);
    expect(problem).toEqual({ key: 'report.tooManyPhotos' });
  });

  it('rechaza archivos que no son fotos o pesan más de 5 MB', () => {
    expect(checkPhotos([], [photo('doc.pdf', 'application/pdf')]).problem).toEqual({
      key: 'report.photoWrongType',
      name: 'doc.pdf',
    });
    expect(
      checkPhotos([], [photo('grande.jpg', 'image/jpeg', MAX_PHOTO_BYTES + 1)]).problem,
    ).toEqual({
      key: 'report.photoTooBig',
      name: 'grande.jpg',
    });
  });
});

describe('transiciones de estado de incidencias', () => {
  it('siguen el flujo reportada → asignada → en atención → resuelta', () => {
    expect(canTransition('REPORTADA', 'ASIGNADA')).toBe(true);
    expect(canTransition('ASIGNADA', 'EN_ATENCION')).toBe(true);
    expect(canTransition('EN_ATENCION', 'RESUELTA')).toBe(true);
  });

  it('no permite saltarse pasos ni cerrar dos veces', () => {
    expect(canTransition('REPORTADA', 'RESUELTA')).toBe(false);
    expect(canTransition('RESUELTA', 'DESCARTADA')).toBe(false);
  });

  it('las cerradas solo pueden reabrirse a revisión', () => {
    expect(INCIDENT_TRANSITIONS.RESUELTA).toEqual(['EN_REVISION']);
    expect(INCIDENT_TRANSITIONS.DESCARTADA).toEqual(['EN_REVISION']);
  });
});

describe('apiFetch con FormData', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    applySession(null);
  });

  it('envía el formulario tal cual, sin forzar Content-Type JSON', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id: 'inc-1' }), { status: 201 }));
    const form = new FormData();
    form.set('type', 'FUGA');

    await apiFetch('/incidents', { method: 'POST', body: form });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.body).toBe(form);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });
});
