import { delay } from '@terra-ui-packages/core-utils';
import { useEffect, useState } from 'react';
import { DataRepo, Snapshot } from 'src/libs/ajax/DataRepo';
import { SamResources } from 'src/libs/ajax/SamResources';
import { Workspaces } from 'src/libs/ajax/workspaces/Workspaces';
import { useRoute } from 'src/libs/nav';

import {
  FileImportRequest,
  ImportRequest,
  PFBManifestImportRequest,
  TDRSnapshotExportImportRequest,
} from './import-types';

type QueryParams = { [key: string]: unknown };

/**
 * Validate that a value is a string. Throw an error if it is not.
 *
 * @param value The value to validate.
 * @param label Label for the value to use in error messages.
 * @returns The validated string value.
 */
const requireString = (value: unknown, label = 'value'): string => {
  if (value === undefined || value === null) {
    throw new Error(`A ${label} is required`);
  }
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return value;
};

/**
 * Validate that a value can be parsed as a URL. Throw an error if it cannot.
 *
 * @param value The value to validate.
 * @param label Label for the value to use in error messages.
 * @returns The parsed URL.
 */
const requireUrl = (value: unknown, label = 'value'): URL => {
  const stringValue = requireString(value, label);
  try {
    return new URL(stringValue);
  } catch {
    throw new Error(`Invalid ${label}: ${value}`);
  }
};

/**
 * Get the requested import format from query parameters. Default to 'bagit' if none is specified.
 *
 * @param queryParams Query parameters from import request.
 * @returns Requested import format.
 */
const getFormat = (queryParams: QueryParams): string => {
  const { format } = queryParams;
  if (format === undefined) {
    return 'bagit';
  }
  if (typeof format !== 'string') {
    throw new Error(`Invalid format: ${format}`);
  }
  return format.toLowerCase();
};

const getFileImportRequest = (queryParams: QueryParams, type: FileImportRequest['type']): FileImportRequest => {
  const url = requireUrl(queryParams.url, 'URL');
  return { type, url };
};

/**
 * Generate a snapshot manifest on demand for importing a TDR snapshot.
 */
const generateSnapshotManifest = async (snapshotId: string): Promise<URL> => {
  const { id } = await DataRepo().snapshot(snapshotId).exportSnapshot();
  const jobApi = DataRepo().job(id);
  let jobInfo = await jobApi.details();
  while (jobInfo.job_status === 'running') {
    await delay(1000);
    jobInfo = await jobApi.details();
  }
  if (jobInfo.job_status !== 'succeeded') {
    throw new Error(`Failed to generate manifest for snapshot ${id}.`);
  }
  const jobResult = await jobApi.result();
  // @ts-ignore - this has an unknown response type, but in this case it should
  // include these fields
  return jobResult?.format?.parquet?.manifest;
};

/**
 * Validate that the snapshot is on the GCP cloud platform.
 *
 * @param snapshot The snapshot to validate.
 * @throws Will throw an error if the snapshot is not on the GCP cloud platform.
 */
const validateGcpSnapshot = (snapshot: Snapshot): void => {
  if (snapshot.cloudPlatform !== 'gcp') {
    throw new Error('Importing by reference is not supported for non-gcp snapshots.');
  }
};

const getTDRSnapshotExportImportRequest = async (queryParams: QueryParams): Promise<TDRSnapshotExportImportRequest> => {
  const snapshotId = requireString(queryParams.snapshotId, 'snapshot ID');
  const syncPermissions = queryParams.tdrSyncPermissions === 'true';

  const { tdrmanifest } = queryParams;
  const manifestUrl = tdrmanifest
    ? requireUrl(tdrmanifest, 'manifest URL')
    : await generateSnapshotManifest(snapshotId);

  let snapshot: Snapshot;
  let snapshotAccessControls: string[];
  try {
    [snapshot, snapshotAccessControls] = await Promise.all([
      DataRepo().snapshot(snapshotId).details(),
      SamResources().getAuthDomains({ resourceTypeName: 'datasnapshot', resourceId: snapshotId }),
    ]);
  } catch (err: unknown) {
    throw new Error('Unable to load snapshot.');
  }

  validateGcpSnapshot(snapshot);

  return {
    type: 'tdr-snapshot-export',
    manifestUrl,
    snapshot,
    snapshotAccessControls,
    syncPermissions,
  };
};

/**
 * Remove query strings from any URLs in a message.
 * A manifest URL is pre-signed: its query string is the credential,
 * so it is sensitive.
 */
export const stripUrlQueryStrings = (message: string): string =>
  message.replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1');

/**
 * Turn a failed validate call into an error to show the user.
 * A 400 carries Orchestration's reason; anything else is reported without detail.
 */
const getManifestValidationError = async (error: unknown): Promise<Error> => {
  if (error instanceof Response && error.status === 400) {
    const body = await error.text();
    let reason = body;
    try {
      reason = JSON.parse(body).message ?? body;
    } catch {
      // Not JSON: use the body as it is.
    }
    if (reason) {
      return new Error(`This manifest cannot be imported: ${stripUrlQueryStrings(reason)}`);
    }
  }
  return new Error('Unable to check the manifest. Try again later.');
};

/**
 * Parse a PFB manifest import request and validate it before the user picks a workspace.
 * If validation fails, the error is shown in place of the import form, so the import cannot proceed.
 */
const getPfbManifestImportRequest = async (queryParams: QueryParams): Promise<PFBManifestImportRequest> => {
  const url = requireUrl(queryParams.url, 'URL');
  try {
    await Workspaces().validateImport(url.toString(), 'pfbmanifest');
  } catch (error: unknown) {
    throw await getManifestValidationError(error);
  }
  return { type: 'pfbmanifest', url };
};

export const getImportRequest = (queryParams: QueryParams): Promise<ImportRequest> => {
  const format = getFormat(queryParams);

  switch (format) {
    case 'pfb':
      return Promise.resolve(getFileImportRequest(queryParams, 'pfb'));
    case 'pfbmanifest':
      /*
      Unlike the other options, PFB Manifest URL is actually validated by cWDS
      before the user picks or creates a workspace.
       */
      return getPfbManifestImportRequest(queryParams);
    case 'bagit':
      return Promise.resolve(getFileImportRequest(queryParams, 'bagit'));
    case 'entitiesjson':
      return Promise.resolve(getFileImportRequest(queryParams, 'entities'));
    case 'tdrexport':
      return getTDRSnapshotExportImportRequest(queryParams);
    default:
      throw new Error(`Invalid format: ${format}`);
  }
};

export type UseImportRequestResult =
  | { status: 'Loading'; message?: string }
  | { status: 'Ready'; importRequest: ImportRequest }
  | { status: 'Error'; error: Error };

/**
 * For each format that takes a long time to prepare, define a message to display while the import request is being loaded.
 */
const messages = {
  tdrexport: 'Preparing your snapshot for import.',
  pfbmanifest: 'Checking your manifest.',
};

export const useImportRequest = (): UseImportRequestResult => {
  const { query } = useRoute();
  const message = messages[String(query.format ?? '').toLowerCase()];

  const [result, setResult] = useState<UseImportRequestResult>({ status: 'Loading', message });
  useEffect(() => {
    (async () => {
      try {
        setResult({ status: 'Loading', message });
        const importRequest = await getImportRequest(query);
        setResult({ status: 'Ready', importRequest });
      } catch (originalError: unknown) {
        const error = originalError instanceof Error ? originalError : new Error('Unknown error');
        setResult({ status: 'Error', error });
      }
    })();
  }, [JSON.stringify(query)]); // eslint-disable-line react-hooks/exhaustive-deps

  return result;
};
