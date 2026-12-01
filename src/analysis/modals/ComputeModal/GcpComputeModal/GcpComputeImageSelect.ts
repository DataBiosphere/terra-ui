import _ from 'lodash/fp';
import React from 'react';
import { h } from 'react-hyperscript-helpers';
import { ComputeImage } from 'src/analysis/useComputeImages';
import { terraMaintainedRStudioImageIds } from 'src/analysis/utils/tool-utils';
import { GroupedSelect } from 'src/components/common';

export interface GcpComputeImageSelectProps {
  readonly selectedComputeImageUrl: string;
  readonly setSelectedComputeImageUrl: (value: string) => void;
  readonly images: ComputeImage[];
  readonly hasCustomOption: boolean;
  readonly customOptionUrl: string;
}

interface ImageSelectOption {
  value: string;
  label?: string;
}

interface ImageSelectOptionGroup {
  label: string;
  options: ImageSelectOption[];
}

export const GcpComputeImageSelect: React.FC<GcpComputeImageSelectProps> = (props: GcpComputeImageSelectProps) => {
  const {
    selectedComputeImageUrl,
    setSelectedComputeImageUrl,
    images,
    hasCustomOption,
    customOptionUrl,
    ...restProps
  } = props;

  const filterImages = (predicate: any): ImageSelectOption[] =>
    _.flow(
      () => images,
      _.filter(predicate),
      _.map(({ label, url }) => ({ label, value: url }))
    )();

  const optionGroups: ImageSelectOptionGroup[] = [
    {
      label: 'TERRA-MAINTAINED JUPYTER ENVIRONMENTS',
      options: filterImages(({ isCommunity, isRStudio }) => !isCommunity && !isRStudio),
    },
    {
      label: 'COMMUNITY-MAINTAINED JUPYTER ENVIRONMENTS (verified partners)',
      options: filterImages(_.get(['isCommunity'])),
    },
    {
      label: 'TERRA-MAINTAINED RSTUDIO ENVIRONMENTS',
      options: filterImages(({ id, isRStudio }) => isRStudio && terraMaintainedRStudioImageIds.includes(id)),
    },
    {
      label: 'COMMUNITY-MAINTAINED RSTUDIO ENVIRONMENTS (verified partners)',
      options: filterImages(({ id, isRStudio }) => isRStudio && !terraMaintainedRStudioImageIds.includes(id)),
    },
    ...(hasCustomOption
      ? [
          {
            label: 'OTHER ENVIRONMENTS',
            options: [{ label: 'Custom Environment', value: customOptionUrl }],
          },
        ]
      : []),
  ];

  return h(GroupedSelect, {
    ...restProps,
    value: selectedComputeImageUrl,
    onChange: ({ value }: any) => {
      setSelectedComputeImageUrl(value);
    },
    isSearchable: true,
    isClearable: false,
    options: optionGroups.filter(({ options }) => options?.length),
  });
};
