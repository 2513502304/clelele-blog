import { useRef } from 'react';
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiEyeOffLine,
  RiFocus3Line,
  RiMovieLine,
  RiSettings3Line,
  RiUserSmileLine,
} from 'react-icons/ri';

interface Props {
  labels: {
    toolbar: string;
    studio: string;
    previous: string;
    next: string;
    characters: string;
    animations: string;
    settings: string;
    hide: string;
    restore: string;
  };
  onStudio: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onCharacters: () => void;
  onAnimations: () => void;
  onSettings: () => void;
  onHide: () => void;
}

const buttons = [
  ['previous', RiArrowLeftSLine],
  ['next', RiArrowRightSLine],
  ['characters', RiUserSmileLine],
  ['animations', RiMovieLine],
  ['studio', RiFocus3Line],
  ['settings', RiSettings3Line],
  ['hide', RiEyeOffLine],
] as const;

export function Live2DControls(props: Props) {
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const suppressedTooltip = useRef<string | null>(null);
  const setTooltip = (value: string) => {
    const tooltip = tooltipRef.current;
    if (!tooltip) return;
    tooltip.textContent = value;
    if (value) tooltip.dataset.visible = 'true';
    else delete tooltip.dataset.visible;
  };
  const actions = {
    studio: props.onStudio,
    previous: props.onPrevious,
    next: props.onNext,
    characters: props.onCharacters,
    animations: props.onAnimations,
    settings: props.onSettings,
    hide: props.onHide,
  };
  return (
    <div className="live2d-controls-shell">
      <span ref={tooltipRef} className="live2d-controls-tooltip" role="tooltip" />
      <div className="live2d-controls" role="toolbar" aria-label={props.labels.toolbar}>
        {buttons.map(([key, Icon]) => (
          <button
            key={key}
            type="button"
            className="live2d-icon-button"
            aria-label={props.labels[key]}
            onMouseEnter={() => {
              if (suppressedTooltip.current !== key) setTooltip(props.labels[key]);
            }}
            onMouseLeave={() => {
              suppressedTooltip.current = null;
              setTooltip('');
            }}
            onFocus={() => {
              if (suppressedTooltip.current !== key) setTooltip(props.labels[key]);
            }}
            onBlur={() => setTooltip('')}
            onClick={() => {
              suppressedTooltip.current = key;
              setTooltip('');
              actions[key]();
            }}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
