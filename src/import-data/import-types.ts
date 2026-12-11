import { Snapshot } from 'src/libs/ajax/DataRepo';

export interface PFBImportRequest {
  type: 'pfb';
  url: URL;
}

/**
 * A manifest URL for multiple PFBs, import are done together as one batch job.
 * The URL is usually a pre-signed URL, so only its host and path may be shown or logged.
 */
export interface PFBManifestImportRequest {
  type: 'pfbmanifest';
  url: URL;
}

export interface BagItImportRequest {
  type: 'bagit';
  url: URL;
}

export interface EntitiesImportRequest {
  type: 'entities';
  url: URL;
}

export type FileImportRequest =
  | PFBImportRequest
  | PFBManifestImportRequest
  | BagItImportRequest
  | EntitiesImportRequest;

export interface TDRSnapshotExportImportRequest {
  type: 'tdr-snapshot-export';
  manifestUrl: URL;
  snapshot: Snapshot;
  snapshotAccessControls: string[];
  syncPermissions: boolean;
}

export type ImportRequest =
  | PFBImportRequest
  | PFBManifestImportRequest
  | BagItImportRequest
  | EntitiesImportRequest
  | TDRSnapshotExportImportRequest;

export interface TemplateWorkspaceInfo {
  name: string;
  namespace: string;
  description: string;
  hasNotebooks: boolean;
  hasWorkflows: boolean;
}
