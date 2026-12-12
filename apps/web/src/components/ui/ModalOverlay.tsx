import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Camada base de todos os modais do app.
 *
 * - Renderiza direto no <body> (portal), para que `position: fixed` seja sempre
 *   relativo à tela. Dentro da página, um ancestral com `transform` (animação de
 *   entrada) fazia o modal ocupar a altura da página inteira e o usuário tinha
 *   que rolar até ele no celular.
 * - Trava a rolagem do fundo enquanto houver algum modal aberto (suporta modais
 *   empilhados).
 * - Move o foco para o painel ao abrir (sem abrir o teclado do celular) e
 *   devolve o foco ao elemento anterior ao fechar.
 * - Fecha com Esc quando `onClose` é informado.
 */

let openModals = 0;
let savedOverflow = '';

function lockBodyScroll() {
  if (openModals === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openModals += 1;
}

function unlockBodyScroll() {
  openModals = Math.max(0, openModals - 1);
  if (openModals === 0) {
    document.body.style.overflow = savedOverflow;
  }
}

type Placement = 'center' | 'sheet' | 'left';

const PLACEMENT_CLASSES: Record<Placement, string> = {
  // Centralizado em qualquer tela
  center: 'items-center justify-center p-4',
  // Folha inferior no celular, centralizado a partir de sm
  sheet: 'items-end justify-center p-0 sm:items-center sm:p-4',
  // Gaveta lateral (menu)
  left: 'items-stretch justify-start',
};

interface ModalOverlayProps {
  children: ReactNode;
  /** Fecha com Esc e (se `closeOnBackdrop`) ao tocar no fundo. */
  onClose?: () => void;
  closeOnBackdrop?: boolean;
  placement?: Placement;
  /** Classe de z-index (padrão z-50). */
  zClassName?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
}

export function ModalOverlay({
  children,
  onClose,
  closeOnBackdrop = false,
  placement = 'center',
  zClassName = 'z-50',
  ariaLabel,
  ariaLabelledBy,
}: ModalOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    lockBodyScroll();
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // Foca o painel (não um campo) para não abrir o teclado virtual sozinho
    const panel = overlayRef.current?.firstElementChild as HTMLElement | null;
    if (panel) {
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
      panel.focus({ preventScroll: true });
      panel.scrollTop = 0;
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && onCloseRef.current) {
        // Só o modal do topo reage
        const overlays = document.querySelectorAll('[data-modal-overlay]');
        if (overlays[overlays.length - 1] === overlayRef.current) {
          e.stopPropagation();
          onCloseRef.current();
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      unlockBodyScroll();
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div
      ref={overlayRef}
      data-modal-overlay=""
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={`fixed inset-0 flex overscroll-contain bg-slate-950/60 backdrop-blur-xs ${PLACEMENT_CLASSES[placement]} ${zClassName}`}
      onClick={closeOnBackdrop && onClose ? onClose : undefined}
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * Classes para o painel de um modal centralizado: nunca passa da altura visível
 * da tela (dvh acompanha a barra do navegador e o teclado) e rola por dentro.
 */
export const MODAL_PANEL_SCROLL =
  'max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain outline-none';
