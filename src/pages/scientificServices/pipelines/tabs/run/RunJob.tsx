import { isEmpty, uniqBy } from 'lodash';
import React, { useEffect, useState } from 'react';
import { Pipeline } from 'src/libs/ajax/teaspoons/teaspoons-models';
import * as Nav from 'src/libs/nav';
import { useRoute } from 'src/libs/nav';
import { PipelinesLayout } from 'src/pages/scientificServices/pipelines/common/PipelinesLayout';
import { PipelineConfigurationForm } from 'src/pages/scientificServices/pipelines/tabs/run/PipelineConfigurationForm';
import { PipelineSelection } from 'src/pages/scientificServices/pipelines/tabs/run/PipelineSelection';

interface RunJobContentProps {
  pipelines: Pipeline[];
}

const RunJobContent = ({ pipelines: pipelinesList }: RunJobContentProps) => {
  // Step 1 (no pipeline selected) shows the pipeline cards; Step 2 (pipeline selected) shows the run form.
  const [selectedPipeline, setSelectedPipeline] = useState<Pipeline>();
  const { query } = useRoute();

  // The URL is the source of truth for the selected pipeline, so keep the selection in sync with it.
  // This handles deep links, the browser back/forward buttons, manual URL edits, and clicking the
  // "Run Job" tab (which clears pipelineName and returns the user to Step 1).
  const { pipelineName, version } = query as { pipelineName?: string; version?: string };
  useEffect(() => {
    if (!pipelineName) {
      setSelectedPipeline(undefined);
      return;
    }

    // Wait for the pipelines list to load before resolving the pipeline from the URL
    if (isEmpty(pipelinesList)) {
      return;
    }

    const matchingPipelines = pipelinesList.filter((p) => p.pipelineName === pipelineName);

    // default to the first match (assumed to be the latest version) if the version is missing or unknown
    const exactMatch = version
      ? matchingPipelines.find((p) => p.pipelineVersion === Number.parseInt(version))
      : undefined;

    setSelectedPipeline(exactMatch ?? matchingPipelines[0]);
  }, [pipelinesList, pipelineName, version]);

  const handleSelectPipeline = (pipeline: Pipeline) => {
    setSelectedPipeline(pipeline);
    Nav.updateSearch({ pipelineName: pipeline.pipelineName, version: pipeline.pipelineVersion });
  };

  const handleBackToPipelineSelection = () => {
    setSelectedPipeline(undefined);
    Nav.updateSearch({});
  };

  // Step 1: choose a pipeline
  if (!selectedPipeline) {
    return (
      <PipelineSelection
        pipelines={uniqBy(pipelinesList, 'pipelineName')}
        isLoading={isEmpty(pipelinesList)}
        onSelect={handleSelectPipeline}
      />
    );
  }

  // Step 2: select version and fill in inputs
  return (
    <PipelineConfigurationForm
      // Remount when the pipeline or version changes so the form starts fresh (inputs, terms, submitted job)
      key={`${selectedPipeline.pipelineName}-${selectedPipeline.pipelineVersion}`}
      pipelines={pipelinesList}
      selectedPipeline={selectedPipeline}
      onSelectPipeline={handleSelectPipeline}
      onBack={handleBackToPipelineSelection}
    />
  );
};

export const RunJob = () => {
  return <PipelinesLayout activeTab='run job' render={({ pipelines }) => <RunJobContent pipelines={pipelines} />} />;
};
