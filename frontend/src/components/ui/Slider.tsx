import React from 'react';
import * as RadixSlider from '@radix-ui/react-slider';

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  ariaLabel: string;
  tone?: 'accent' | 'brass' | 'certainty';
}

const FILL_CLASS = {
  accent: 'bg-accent',
  brass: 'bg-brass',
  certainty: 'bg-certainty',
};

const THUMB_BORDER = {
  accent: 'border-accent',
  brass: 'border-brass',
  certainty: 'border-certainty',
};

export const Slider: React.FC<SliderProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  tone = 'accent',
}) => (
  <RadixSlider.Root
    value={[value]}
    min={min}
    max={max}
    step={step}
    aria-label={ariaLabel}
    onValueChange={(vals) => onChange(vals[0])}
    className="relative flex items-center select-none touch-none w-full h-5"
  >
    <RadixSlider.Track className="bg-surface-3 border border-line relative grow rounded-full h-1.5 overflow-hidden">
      <RadixSlider.Range className={`absolute h-full rounded-full ${FILL_CLASS[tone]}`} />
    </RadixSlider.Track>
    <RadixSlider.Thumb
      className={`block w-3.5 h-3.5 rounded-full bg-surface-2 border-2 ${THUMB_BORDER[tone]} shadow-card hover:scale-110 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
    />
  </RadixSlider.Root>
);
