import { runtimeToolLabels } from 'src/analysis/utils/tool-utils';
import { ComputeImageProvider, ComputeImageRaw } from 'src/libs/ajax/compute-image-providers/ComputeImageProvider';
import { GoogleStorage, GoogleStorageContract } from 'src/libs/ajax/GoogleStorage';
import { asMockedFn } from 'src/testing/test-utils';

jest.mock('src/libs/ajax/GoogleStorage');
jest.mock('src/libs/config', () => ({
  ...jest.requireActual('src/libs/config'),
  getConfig: jest.fn().mockReturnValue({ terraDockerImageBucket: 'bucket', terraDockerVersionsFile: 'versions.json' }),
}));

const makeRawImage = (id: string, image: string, extra: Partial<ComputeImageRaw> = {}): ComputeImageRaw => ({
  id,
  image,
  label: id,
  packages: `https://example.com/${id}-versions.json`,
  requiresSpark: false,
  updated: '2026-12-01',
  version: '1.0.0',
  ...extra,
});

describe('ComputeImageProvider.listImages', () => {
  it.each([
    {
      raw: makeRawImage('terra-jupyter', 'us.gcr.io/broad-dsp-gcr-public/terra-jupyter:1.0.0'),
      expected: { toolLabel: runtimeToolLabels.Jupyter, isRStudio: false, isTerraSupported: true },
    },
    {
      raw: makeRawImage('terra-rstudio', 'us.gcr.io/broad-dsp-gcr-public/terra-rstudio:1.0.0'),
      expected: { toolLabel: runtimeToolLabels.RStudio, isRStudio: true, isTerraSupported: true },
    },
    {
      raw: makeRawImage('terra-jupyter-gatk', 'us.gcr.io/broad-dsp-gcr-public/terra-jupyter-gatk:2.3.9'),
      expected: { toolLabel: runtimeToolLabels.Jupyter, isRStudio: false, isTerraSupported: true },
    },
    {
      raw: makeRawImage('RStudio', 'us.gcr.io/broad-dsp-gcr-public/anvil-rstudio-bioconductor:3.21.0', {
        isRStudio: true,
      }),
      expected: { toolLabel: runtimeToolLabels.RStudio, isRStudio: true, isTerraSupported: true },
    },
    {
      raw: makeRawImage('Pegasus', 'cumulusprod/pegasus-terra:1.6.0', { isCommunity: true }),
      expected: { toolLabel: runtimeToolLabels.Jupyter, isRStudio: false, isTerraSupported: false },
    },
  ])('normalizes image $raw.id', async ({ raw, expected }) => {
    // Arrange
    const getObjectPreview = jest.fn().mockResolvedValue({ json: () => Promise.resolve([raw]) });
    asMockedFn(GoogleStorage).mockReturnValue({
      getObjectPreview,
    } as Partial<GoogleStorageContract> as GoogleStorageContract);

    // Act
    const images = await ComputeImageProvider.listImages('test-project');

    // Assert
    expect(images).toEqual([expect.objectContaining({ id: raw.id, url: raw.image, ...expected })]);
  });
});
