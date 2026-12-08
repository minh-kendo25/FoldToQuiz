import { Sparkles } from 'lucide-react';
import type { CSSProperties } from 'react';

const streams = [
  [-164, -1.2],
  [-140, -2.7],
  [-116, -0.4],
  [-77, -1.8],
  [-49, -3.1],
  [-22, -0.8],
  [10, -2.1],
  [35, -0.2],
  [68, -1.6],
  [109, -3.3],
  [136, -1],
  [158, -2.5],
];

export function AiActivity() {
  return (
    <div className="ai-activity" aria-hidden="true" data-testid="ai-activity">
      <div className="ai-orbit ai-orbit-outer" />
      <div className="ai-orbit" />
      {streams.map(([angle, delay], index) => (
        <div
          className="ai-ray"
          key={angle}
          style={
            {
              '--ray-angle': `${angle}deg`,
              '--ray-delay': `${delay}s`,
              '--ray-color': ['#a69aff', '#60e9ff', '#ffa0e3'][index % 3],
            } as CSSProperties
          }
        >
          <span />
        </div>
      ))}
      <span className="ai-core">
        <Sparkles size={30} />
      </span>
    </div>
  );
}
