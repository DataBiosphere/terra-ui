import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Teaspoons, TeaspoonsContract } from 'src/libs/ajax/teaspoons/Teaspoons';
import { Pipeline } from 'src/libs/ajax/teaspoons/teaspoons-models';
import * as Nav from 'src/libs/nav';
import { usePipelinesList } from 'src/pages/scientificServices/pipelines/hooks/usePipelinesList';
import {
  mockPipelineWithDetails,
  mockUserPipelineQuotaDetails,
} from 'src/pages/scientificServices/pipelines/utils/mock-utils';
import { asMockedFn, partial, renderWithAppContexts as render } from 'src/testing/test-utils';

import { RunJob } from './RunJob';

// Mock dependencies
jest.mock('src/libs/ajax/teaspoons/Teaspoons');

jest.mock('src/pages/scientificServices/pipelines/hooks/usePipelinesList', () => ({
  usePipelinesList: jest.fn(),
}));

// Mock page navigation functions
jest.mock('src/libs/nav', () => ({
  ...jest.requireActual('src/libs/nav'),
  getPath: jest.fn(() => '/test/'),
  getLink: jest.fn(() => '/#pipelines/terms-of-service?document=termsOfService'),
  useRoute: jest.fn(() => ({ query: {} })),
  updateSearch: jest.fn(),
}));

describe('RunJob', () => {
  const arrayPipelineV2: Pipeline = {
    pipelineName: 'array_imputation',
    displayName: 'Array Imputation',
    pipelineVersion: 2,
    description: 'Test pipeline for array imputation v2',
  };

  const arrayPipelineV1: Pipeline = {
    pipelineName: 'array_imputation',
    displayName: 'Array Imputation',
    pipelineVersion: 1,
    description: 'Test pipeline for array imputation v1',
  };

  const lowPassPipeline: Pipeline = {
    pipelineName: 'low_pass_imputation',
    displayName: 'Low Pass Imputation',
    pipelineVersion: 1,
    description: 'Test pipeline for low pass imputation',
  };

  // The API returns every version of every pipeline, latest version first
  const allPipelines = [arrayPipelineV2, arrayPipelineV1, lowPassPipeline];

  const mockTeaspoonsContract = partial<TeaspoonsContract>({
    getPipelineDetails: jest
      .fn()
      .mockImplementation((pipelineName: string) => Promise.resolve(mockPipelineWithDetails(pipelineName))),
    getQuotaForPipeline: jest
      .fn()
      .mockImplementation((pipelineName: string) => Promise.resolve(mockUserPipelineQuotaDetails(pipelineName))),
  });

  const mockQuery = (query: Record<string, string>) => {
    asMockedFn(Nav.useRoute).mockReturnValue({ query } as any);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    asMockedFn(Teaspoons).mockReturnValue(mockTeaspoonsContract);
    asMockedFn(usePipelinesList).mockReturnValue({
      pipelines: allPipelines,
      uniquePipelines: [arrayPipelineV2, lowPassPipeline],
      isLoading: false,
      error: undefined,
    });
    mockQuery({});
  });

  describe('Pipeline selection', () => {
    it('starts on pipeline selection without selecting any pipeline', () => {
      render(<RunJob />);

      expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
      expect(screen.queryByText(/Configure and run/)).not.toBeInTheDocument();
      expect(screen.queryByText('Submit')).not.toBeInTheDocument();
      expect(mockTeaspoonsContract.getPipelineDetails).not.toHaveBeenCalled();
    });

    it('shows one card per pipeline, even when a pipeline has multiple versions', () => {
      render(<RunJob />);

      expect(screen.getByRole('button', { name: 'Select pipeline Array Imputation' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Select pipeline Low Pass Imputation' })).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /Select pipeline/ })).toHaveLength(2);
    });

    it('shows the description of the latest version on the pipeline card', () => {
      render(<RunJob />);

      expect(screen.getByText('Test pipeline for array imputation v2')).toBeInTheDocument();
      expect(screen.queryByText('Test pipeline for array imputation v1')).not.toBeInTheDocument();
    });

    it('shows the layout loading message and no pipeline cards while pipelines are loading', () => {
      asMockedFn(usePipelinesList).mockReturnValue({
        pipelines: [],
        uniquePipelines: [],
        isLoading: true,
        error: undefined,
      });

      render(<RunJob />);

      expect(screen.getByText('Loading Data Science Services...')).toBeInTheDocument();
      expect(screen.queryByText('Select a pipeline')).not.toBeInTheDocument();
    });
  });

  describe('Pipeline configuration form', () => {
    it('moves to the configuration form for the latest version when a pipeline card is clicked', async () => {
      const user = userEvent.setup();
      render(<RunJob />);

      await user.click(screen.getByRole('button', { name: 'Select pipeline Array Imputation' }));

      expect(screen.getByText(/Configure and run/)).toBeInTheDocument();
      expect(screen.queryByText('Select a pipeline')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 2);
      });
      await waitFor(() => {
        expect(screen.getByText('Submit')).toBeInTheDocument();
      });
    });

    it('updates the URL when a pipeline card is clicked', async () => {
      const user = userEvent.setup();
      render(<RunJob />);

      await user.click(screen.getByRole('button', { name: 'Select pipeline Low Pass Imputation' }));

      expect(asMockedFn(Nav.updateSearch)).toHaveBeenCalledWith({ pipelineName: 'low_pass_imputation', version: 1 });
    });

    it('loads the other version and updates the URL when a different version is selected', async () => {
      const user = userEvent.setup();
      render(<RunJob />);

      await user.click(screen.getByRole('button', { name: 'Select pipeline Array Imputation' }));
      await user.click(screen.getByLabelText(/selected pipeline/i));
      await user.click(screen.getByText('v1'));

      expect(asMockedFn(Nav.updateSearch)).toHaveBeenCalledWith({ pipelineName: 'array_imputation', version: 1 });
      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 1);
      });
    });

    it('returns to pipeline selection and clears the URL when the back button is clicked', async () => {
      const user = userEvent.setup();
      render(<RunJob />);

      await user.click(screen.getByRole('button', { name: 'Select pipeline Array Imputation' }));
      await user.click(screen.getByRole('button', { name: /Pipeline selection/ }));

      expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
      expect(screen.queryByText(/Configure and run/)).not.toBeInTheDocument();
      expect(asMockedFn(Nav.updateSearch)).toHaveBeenLastCalledWith({});
    });

    it('allows the user to select a different pipeline after going back', async () => {
      const user = userEvent.setup();
      render(<RunJob />);

      await user.click(screen.getByRole('button', { name: 'Select pipeline Array Imputation' }));
      await user.click(screen.getByRole('button', { name: /Pipeline selection/ }));
      await user.click(screen.getByRole('button', { name: 'Select pipeline Low Pass Imputation' }));

      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('low_pass_imputation', 1);
      });
    });
  });

  describe('Query parameters', () => {
    it('stays on pipeline selection when no query params are provided', () => {
      render(<RunJob />);

      expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
      expect(mockTeaspoonsContract.getPipelineDetails).not.toHaveBeenCalled();
    });

    it('opens the configuration form for the pipeline named in the pipelineName query param', async () => {
      mockQuery({ pipelineName: 'low_pass_imputation' });

      render(<RunJob />);

      expect(screen.getByText(/Configure and run/)).toBeInTheDocument();
      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('low_pass_imputation', 1);
      });
    });

    it('defaults to the latest version when only pipelineName is provided', async () => {
      mockQuery({ pipelineName: 'array_imputation' });

      render(<RunJob />);

      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 2);
      });
    });

    it('opens the version named in the version query param', async () => {
      mockQuery({ pipelineName: 'array_imputation', version: '1' });

      render(<RunJob />);

      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 1);
      });
    });

    it('falls back to the latest version when the specified version is not found', async () => {
      mockQuery({ pipelineName: 'array_imputation', version: '99' });

      render(<RunJob />);

      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 2);
      });
    });

    it('stays on pipeline selection when the pipelineName query param does not match any pipeline', () => {
      mockQuery({ pipelineName: 'nonexistent_pipeline' });

      render(<RunJob />);

      expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
      expect(mockTeaspoonsContract.getPipelineDetails).not.toHaveBeenCalled();
    });

    it('waits for pipelines to load before opening the pipeline from the query params', async () => {
      mockQuery({ pipelineName: 'array_imputation' });
      asMockedFn(usePipelinesList).mockReturnValue({
        pipelines: [],
        uniquePipelines: [],
        isLoading: true,
        error: undefined,
      });

      const { rerender } = render(<RunJob />);
      expect(screen.getByText('Loading Data Science Services...')).toBeInTheDocument();

      asMockedFn(usePipelinesList).mockReturnValue({
        pipelines: allPipelines,
        uniquePipelines: [arrayPipelineV2, lowPassPipeline],
        isLoading: false,
        error: undefined,
      });
      rerender(<RunJob />);

      expect(screen.getByText(/Configure and run/)).toBeInTheDocument();
      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 2);
      });
    });

    it('updates the page when the query params change', async () => {
      mockQuery({ pipelineName: 'array_imputation', version: '2' });
      const { rerender } = render(<RunJob />);
      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('array_imputation', 2);
      });

      mockQuery({ pipelineName: 'low_pass_imputation' });
      rerender(<RunJob />);

      await waitFor(() => {
        expect(mockTeaspoonsContract.getPipelineDetails).toHaveBeenCalledWith('low_pass_imputation', 1);
      });
    });

    it('returns to pipeline selection when the pipelineName query param is cleared', () => {
      mockQuery({ pipelineName: 'array_imputation', version: '2' });
      const { rerender } = render(<RunJob />);
      expect(screen.getByText(/Configure and run/)).toBeInTheDocument();

      mockQuery({});
      rerender(<RunJob />);

      expect(screen.getByText('Select a pipeline')).toBeInTheDocument();
      expect(screen.queryByText(/Configure and run/)).not.toBeInTheDocument();
    });
  });
});
