import { useEffect, useRef } from 'react';

import { Heading, Spinner } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { InstrumentRenderer } from '@opendatacapture/react-core';
import type { InstrumentSubmitHandler } from '@opendatacapture/react-core';
import { $Language } from '@opendatacapture/schemas/core';
import type { UnilingualInstrumentInfo } from '@opendatacapture/schemas/instrument';
import type { CreateInstrumentRecordData, InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import { $FileMetadata, $PresignedUrls, $UploadCompleteData } from '@opendatacapture/schemas/storage';
import { createFileRoute, useLocation, useNavigate } from '@tanstack/react-router';
import axios from 'axios';
import { z } from 'zod/v4';

import { NavigationBlocker } from '@/components/NavigationBlocker';
import { PageHeader } from '@/components/PageHeader';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useGroupQuery } from '@/hooks/useGroupQuery';
import { useInstrumentBundle } from '@/hooks/useInstrumentBundle';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useAppStore } from '@/store';
import { requireRecordAccess } from '@/utils/group-access';

type FileContext = Extract<InstrumentSubmitHandler.AnyContext, { kind: 'FILE' }>;

type UnfinishedUpload = {
  /** What the API was asked to complete the record with, which it may have done without its response arriving */
  completion?: $UploadCompleteData;
  recordId: string;
};

const RouteComponent = () => {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentSession = useAppStore((store) => store.currentSession);

  const params = Route.useParams();
  const { language } = Route.useSearch();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { timeZone } = useDateFormatters();
  // What a failed file upload leaves behind, so that submitting again resumes its record. Kept by the
  // selection of files: every attempt writes to the same places in storage, where other files would
  // replace the ones the record may already describe.
  const unfinishedUploadsRef = useRef(new WeakMap<FileContext['uploadMap'], UnfinishedUpload>());

  const info = location.state.info as UnilingualInstrumentInfo;

  const instrumentBundleQuery = useInstrumentBundle(params.id);
  const setupStateQuery = useSetupStateQuery();
  // Read from the server rather than from `currentGroup`, whose settings are the copy the sign-in
  // token carried: a group whose choice was changed after this user signed in would otherwise be
  // celebrated the way it was configured then. Never refetched, for the reason `useInstrumentBundle`
  // gives: queries throw on error, so a focus refetch that failed mid-administration would replace
  // the open instrument, and everything entered into it, with the error boundary — and the group's
  // choice of celebration is not worth honouring at that price while one instrument is open. A read
  // that fails outright falls through to the instance-wide setting for the same reason: nothing here
  // but the celebration depends on it, so it must not be able to stop an instrument being
  // administered.
  const groupQuery = useGroupQuery(currentGroup?.id, { staleTime: Infinity, throwOnError: false });

  // The group's own choice wins where it has made one: a study may need the celebration off for its
  // participants whatever the rest of the instance draws.
  const completionAnimation =
    groupQuery.data?.settings.seriesCompletionAnimation ?? setupStateQuery.data.seriesCompletionAnimation;

  const title = info?.clientDetails?.title ?? info?.details.title;

  useEffect(() => {
    if (!currentSession?.id) {
      void navigate({ ignoreBlocker: true, to: '/instruments/accessible-instruments' });
    }
  }, [currentSession?.id]);

  const createRecord = async (result: InstrumentSubmitHandler.AnyContext) => {
    const response = await axios.post<InstrumentRecord>('/v1/instrument-records', {
      data: result.data,
      date: currentSession!.date,
      groupId: currentGroup?.id,
      instrumentId: result.instrumentId,
      // Record which series instrument (if any) orchestrated this collection: the series' identity
      // encodes the exact ordered composition of its items, so it must be preserved in the metadata.
      seriesInstrumentId: result.kind === 'SERIES' ? result.seriesInstrumentId : undefined,
      sessionId: currentSession!.id,
      subjectId: currentSession!.subject!.id
    } satisfies CreateInstrumentRecordData);
    return response.data;
  };

  const uploadFiles = async (recordId: string, { onNext, onProgress, uploadMap }: FileContext) => {
    const presignedUrlsResponse = await axios.get<$PresignedUrls>(
      `/v1/instrument-records/${recordId}/files/upload-urls`
    );

    const presignedUrls = presignedUrlsResponse.data;

    for (const basename in presignedUrls) {
      const filesToUpload = uploadMap[basename];
      if ((filesToUpload?.length ?? 0) > (presignedUrls[basename]?.length ?? 0)) {
        throw new Error(
          `Files to upload (${filesToUpload?.length}) for file group with basename '${basename}' exceeds available presigned URLs (${presignedUrls[basename]?.length})`
        );
      }
    }

    const uploads: { [id: string]: $FileMetadata[] } = {};
    for (const basename in presignedUrls) {
      uploads[basename] = [];
      const filesToUpload = uploadMap[basename]!;
      for (let i = 0; i < filesToUpload.length; i++) {
        const file = filesToUpload[i]!;
        const { location, url } = presignedUrls[basename]![i]!;
        await axios.put(url, file, {
          headers: {
            'Content-Type': file.type
          },
          meta: {
            disableDefaultAuth: true,
            disableDefaultTimeout: true
          },
          onUploadProgress: (event) => {
            onProgress(file, event);
          }
        });
        uploads[basename].push({ location, name: file.name, size: file.size });
        onNext();
      }
    }

    return uploads;
  };

  const handleSubmit: InstrumentSubmitHandler = async (result) => {
    if (result.kind !== 'FILE') {
      await createRecord(result);
      return;
    }
    const { uploadMap } = result;
    const upload: UnfinishedUpload = unfinishedUploadsRef.current.get(uploadMap) ?? {
      recordId: (await createRecord(result)).id
    };
    unfinishedUploadsRef.current.set(uploadMap, upload);
    upload.completion ??= { uploads: await uploadFiles(upload.recordId, result) };
    await axios.post(`/v1/instrument-records/${upload.recordId}/files/upload-complete`, upload.completion, {
      // The API answers 409 for a completed record, which only an earlier request with these files can have done.
      validateStatus: (status) => (status >= 200 && status < 300) || status === 409
    });
  };

  if (!instrumentBundleQuery.data) {
    return <Spinner />;
  }

  return (
    <div className="flex grow flex-col">
      <PageHeader>
        <Heading className="text-center" variant="h2">
          {title ?? t('core.instrument')}
        </Heading>
      </PageHeader>
      <div className="grow">
        <InstrumentRenderer
          savesSubmissions
          className="mx-auto max-w-3xl"
          completionAnimation={completionAnimation}
          language={language}
          NavigationBlocker={NavigationBlocker}
          subject={currentSession?.subject ?? undefined}
          target={instrumentBundleQuery.data}
          timeCollected={currentSession?.date.getTime()}
          timeZone={timeZone}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
};

export const Route = createFileRoute('/_app/instruments/render/$id')({
  beforeLoad: () => {
    requireRecordAccess(useAppStore.getState());
  },
  component: RouteComponent,
  validateSearch: z.object({ language: $Language.optional() })
});
