import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Pipeline } from 'src/libs/ajax/teaspoons/teaspoons-models';
import { mockPipeline } from 'src/pages/scientificServices/pipelines/utils/mock-utils';
import { renderWithAppContexts as render } from 'src/testing/test-utils';

import { PipelineSelection } from './PipelineSelection';

describe('PipelineSelection', () => {
  const mockOnSelect = jest.fn();

  const pipelines: Pipeline[] = [
    mockPipeline('array_imputation'),
    mockPipeline('low_pass_imputation'),
    mockPipeline('sv_imputation'),
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the step heading and instructions', () => {
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
    expect(screen.getByText(/Select a pipeline to get started/)).toBeInTheDocument();
  });

  it('renders a card with the display name and description for each pipeline', () => {
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    expect(screen.getAllByRole('button')).toHaveLength(pipelines.length);
    pipelines.forEach((pipeline) => {
      expect(screen.getByRole('button', { name: `Select pipeline ${pipeline.displayName}` })).toBeInTheDocument();
      expect(screen.getByText(pipeline.displayName)).toBeInTheDocument();
      expect(screen.getByText(pipeline.description)).toBeInTheDocument();
    });
  });

  it('does not select any pipeline by default', () => {
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    expect(mockOnSelect).not.toHaveBeenCalled();
  });

  it('calls onSelect with the pipeline when its card is clicked', async () => {
    const user = userEvent.setup();
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    await user.click(screen.getByRole('button', { name: 'Select pipeline low_pass_imputation display name' }));

    expect(mockOnSelect).toHaveBeenCalledTimes(1);
    expect(mockOnSelect).toHaveBeenCalledWith(pipelines[1]);
  });

  it('calls onSelect when a card is activated with the keyboard', async () => {
    const user = userEvent.setup();
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    screen.getByRole('button', { name: 'Select pipeline sv_imputation display name' }).focus();
    await user.keyboard('{Enter}');

    expect(mockOnSelect).toHaveBeenCalledTimes(1);
    expect(mockOnSelect).toHaveBeenCalledWith(pipelines[2]);
  });

  it('italicizes "All of Us" in the pipeline name and description', () => {
    const allOfUsPipeline: Pipeline = {
      ...mockPipeline('array_imputation'),
      displayName: 'All of Us Array',
      description: 'Imputation for the All of Us program',
    };
    render(<PipelineSelection pipelines={[allOfUsPipeline]} onSelect={mockOnSelect} />);

    const italicized = screen.getAllByText('All of Us');
    expect(italicized).toHaveLength(2);
    italicized.forEach((element) => expect(element).toHaveStyle({ fontStyle: 'italic' }));
  });

  it('shows a loading message and no cards while loading', () => {
    render(<PipelineSelection pipelines={[]} isLoading onSelect={mockOnSelect} />);

    expect(screen.getByText(/Loading pipelines/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not show the loading message once pipelines have loaded', () => {
    render(<PipelineSelection pipelines={pipelines} onSelect={mockOnSelect} />);

    expect(screen.queryByText(/Loading pipelines/)).not.toBeInTheDocument();
  });

  it('renders no cards when there are no pipelines', () => {
    render(<PipelineSelection pipelines={[]} onSelect={mockOnSelect} />);

    expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
