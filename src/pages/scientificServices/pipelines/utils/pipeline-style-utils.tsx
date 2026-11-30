import { Icon } from '@terra-ui-packages/components';
import React, { ReactNode } from 'react';
import { Pipeline, PipelineRunStatus } from 'src/libs/ajax/teaspoons/teaspoons-models';
import colors from 'src/libs/colors';

export const getPipelineStatusColor = (status: PipelineRunStatus): string => {
  switch (status) {
    case 'SUCCEEDED':
      return colors.success();
    case 'RUNNING':
      return colors.accent();
    case 'FAILED':
      return colors.danger();
    default:
      return colors.accent();
  }
};

export const getPipelineStatusIcon = (status: PipelineRunStatus | string, size = 16): ReactNode => {
  switch (status) {
    case 'SUCCEEDED':
      return <Icon icon='success-standard' size={size} style={{ color: getPipelineStatusColor(status) }} />;
    case 'RUNNING':
      return <Icon icon='sync' size={size} style={{ color: getPipelineStatusColor(status) }} />;
    case 'PREPARING':
      return <Icon icon='sync' size={size} style={{ color: getPipelineStatusColor(status) }} />;
    case 'FAILED':
      return <Icon icon='warning-standard' size={size} style={{ color: getPipelineStatusColor(status) }} />;
    default:
      return null;
  }
};

export const getPipelineColor = (pipelineName: string): string => {
  switch (pipelineName) {
    case 'array_imputation':
      return '#4D72AA4D';
    case 'low_pass_imputation':
      return '#AA4D8B4D';
    case 'sv_imputation':
      return '#C1683A4D';
    default:
      return '#8FBC8A4D';
  }
};

// Returns the pipeline's color at full strength (getPipelineColor includes a translucent alpha channel)
export const getPipelineAccentColor = (pipelineName: string): string => getPipelineColor(pipelineName).slice(0, 7);

// Same hue as the Job History color, but at lower opacity (over white) so the cards look hazy rather than saturated.
export const getPipelineCardTint = (pipeline: Pipeline): string => `${getPipelineAccentColor(pipeline.pipelineName)}20`;
