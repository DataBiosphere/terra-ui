import { Clickable, Spinner } from '@terra-ui-packages/components';
import React from 'react';
import { Pipeline } from 'src/libs/ajax/teaspoons/teaspoons-models';
import colors from 'src/libs/colors';
import { AoUStylizedString } from 'src/pages/scientificServices/pipelines/utils/AoUStylizedString';
import {
  getPipelineAccentColor,
  getPipelineCardTint,
} from 'src/pages/scientificServices/pipelines/utils/pipeline-style-utils';

interface PipelineSelectionCardsProps {
  /** One entry per distinct pipeline (latest version). */
  pipelines: Pipeline[];
  isLoading?: boolean;
  onSelect: (pipeline: Pipeline) => void;
}

/** Step 1 of Run Job: pick a pipeline. Nothing is selected by default. */
export const PipelineSelectionCards = ({ pipelines, isLoading, onSelect }: PipelineSelectionCardsProps) => (
  <div style={{ margin: '1rem 2rem' }}>
    <h2 style={{ marginBottom: '0.25rem' }}>Select a pipeline</h2>
    <p style={{ marginTop: 0, color: colors.dark(0.8) }}>
      Select a pipeline to get started. You can choose a version and provide inputs in the next step.
    </p>
    {isLoading ? (
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Spinner /> Loading pipelines...
      </div>
    ) : (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
        {pipelines.map((pipeline) => (
          <Clickable
            key={pipeline.pipelineName}
            aria-label={`Select pipeline ${pipeline.displayName}`}
            onClick={() => onSelect(pipeline)}
            style={{
              // Cards grow and shrink with the available width (min 280px basis, capped at 480px)
              flex: '1 1 280px',
              maxWidth: 480,
              minHeight: 140,
              boxSizing: 'border-box',
              padding: '1rem',
              borderRadius: 8,
              border: '1px solid #d6d9dc',
              backgroundColor: '#fff',
              backgroundImage: `linear-gradient(${getPipelineCardTint(pipeline)}, ${getPipelineCardTint(pipeline)})`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              textAlign: 'left',
            }}
            hover={{ border: `1px solid ${getPipelineAccentColor(pipeline.pipelineName)}` }}
          >
            {/* Reserve two lines for the title so descriptions line up across cards, whether the name wraps or not. */}
            <div style={{ fontSize: '1.1rem', fontWeight: 600, lineHeight: 1.3, minHeight: '2.6em' }}>
              <AoUStylizedString text={pipeline.displayName} />
            </div>
            {/* Wrapped in a block element: AoUStylizedString returns sibling spans, which would otherwise
                become separate flex items inside the card and break onto their own lines. */}
            <div>
              <AoUStylizedString text={pipeline.description} />
            </div>
          </Clickable>
        ))}
      </div>
    )}
  </div>
);
