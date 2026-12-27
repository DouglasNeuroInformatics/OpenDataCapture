import { InjectModel } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { FileInstrument } from '@opendatacapture/runtime-core';
import type { $InstrumentRecordFile, $InstrumentRecordFiles } from '@opendatacapture/schemas/instrument-records';
import type { $FileMetadata, $PresignedUrls, $UploadCompleteData } from '@opendatacapture/schemas/storage';
import { Prisma } from '@prisma/client';
import { range } from 'lodash-es';

import { accessibleQuery, forcedAppSubject } from '@/auth/ability.utils';
import { InstrumentsService } from '@/instruments/instruments.service';
import { StorageService } from '@/storage/storage.service';

import type { FileUploadAssociations } from './files.types';

@Injectable()
export class FilesService {
  constructor(
    @InjectModel('InstrumentRecord') private readonly instrumentRecordModel: Model<'InstrumentRecord'>,
    private readonly instrumentsService: InstrumentsService,
    private readonly storageService: StorageService
  ) {}

  async find(recordId: string, currentUser: RequestUser): Promise<$InstrumentRecordFiles> {
    const record = await this.instrumentRecordModel.findUnique({
      include: {
        files: true
      },
      where: {
        AND: [
          accessibleQuery(currentUser.ability, 'read', 'InstrumentRecord'),
          {
            files: {
              every: accessibleQuery(currentUser.ability, 'read', 'InstrumentRecordFile')
            }
          }
        ],
        id: recordId
      }
    });

    if (!record) {
      throw new NotFoundException(`Could not find record with ID '${recordId}'`);
    }

    const instrument = await this.findFileInstrumentById(record.instrumentId);

    const files: { [basename: string]: $InstrumentRecordFile[] } = {};
    for (const fileGroup of instrument.content.fileGroups) {
      const groupFiles = record.files
        .filter((file) => file.basename === fileGroup.basename)
        .toSorted((a, b) => a.index - b.index);
      files[fileGroup.basename] = await Promise.all(
        groupFiles.map(async (file) => {
          const presigned = await this.storageService.getPresignedDownloadUrl({
            groupId: file.groupId,
            location: {
              basename: file.basename,
              index: file.index
            },
            recordId: file.recordId
          });
          return {
            exp: presigned.exp,
            name: file.name,
            size: file.size,
            url: presigned.url
          };
        })
      );
    }

    return files;
  }

  async getPresignedUploadUrls(recordId: string, currentUser: RequestUser): Promise<$PresignedUrls> {
    const { groupId, instrument } = await this.getAssociations(recordId, currentUser);

    const presignedUrls: $PresignedUrls = {};
    for (const fileGroup of instrument.content.fileGroups) {
      presignedUrls[fileGroup.basename] = await Promise.all(
        range(fileGroup.count.max).map((index) => {
          return this.storageService.getPresignedUploadUrl({
            groupId,
            location: {
              basename: fileGroup.basename,
              index
            },
            recordId
          });
        })
      );
    }

    return presignedUrls;
  }

  async setUploadComplete(recordId: string, data: $UploadCompleteData, currentUser: RequestUser): Promise<void> {
    const { groupId, instrument } = await this.getAssociations(recordId, currentUser);
    const files = this.validateFiles(data.uploads, instrument.content.fileGroups);
    try {
      await this.instrumentRecordModel.update({
        data: {
          files: {
            create: files.map((file) => ({
              basename: file.location.basename,
              group: groupId ? { connect: { id: groupId } } : undefined,
              index: file.location.index,
              name: file.name,
              size: file.size
            }))
          },
          pending: false
        },
        where: {
          id: recordId,
          pending: true
        }
      });
    } catch (err) {
      // P2025 is "no record matched the where clause": since it was read above, the record was completed
      // by a repeat of this request, or deleted. Reading it again throws the exception for either.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        await this.getAssociations(recordId, currentUser);
      }
      throw err;
    }
  }

  private async findFileInstrumentById(instrumentId: string): Promise<FileInstrument> {
    const instrument = await this.instrumentsService.findById(instrumentId);
    if (instrument.kind !== 'FILE') {
      throw new UnprocessableEntityException('Cannot perform operation for non-file instrument');
    }
    return instrument;
  }

  private async getAssociations(recordId: string, currentUser: RequestUser): Promise<FileUploadAssociations> {
    const record = await this.instrumentRecordModel.findUnique({
      select: {
        groupId: true,
        instrumentId: true,
        pending: true
      },
      where: {
        id: recordId
      }
    });

    if (!record) {
      throw new NotFoundException(`Could not find record with ID '${recordId}'`);
    } else if (!record.pending) {
      throw new ConflictException('Upload already completed');
    }

    const canUpload = currentUser.ability.can(
      'create',
      forcedAppSubject('InstrumentRecordFile', { groupId: record.groupId })
    );

    if (!canUpload) {
      throw new ForbiddenException(`Cannot upload files for record with ID '${recordId}'`);
    }

    const instrument = await this.findFileInstrumentById(record.instrumentId);

    return {
      groupId: record.groupId,
      instrument
    };
  }

  private validateFiles(
    uploads: { [id: string]: $FileMetadata[] },
    fileGroups: FileInstrument.FileGroup[]
  ): $FileMetadata[] {
    // Not read off `uploads` itself, where a group left out would find any property that every object
    // inherits under its basename, such as `constructor`.
    const uploadsByBasename = new Map(Object.entries(uploads));
    for (const fileGroup of fileGroups) {
      const uploadedFiles = uploadsByBasename.get(fileGroup.basename) ?? [];
      const actual = uploadedFiles.length;
      const { max, min } = fileGroup.count;
      if (actual < min || actual > max) {
        const expected = min === max ? `${min}` : `between ${min} and ${max}`;
        throw new BadRequestException(
          `Invalid file count for file group '${fileGroup.basename}': expected ${expected} file(s), but got '${actual}'`
        );
      }
      const indexes = new Set<number>();
      for (const file of uploadedFiles) {
        // The location is where a download looks for the file, so it has to be one that an upload url was
        // issued for in this group, and no two files can share it.
        const { basename, index } = file.location;
        if (basename !== fileGroup.basename || index < 0 || index >= max || indexes.has(index)) {
          throw new BadRequestException(
            `Invalid location for file '${file.name}' in file group '${fileGroup.basename}': basename '${basename}', index ${index}`
          );
        }
        indexes.add(index);
      }
    }
    // Files sent for a misspelled optional group would otherwise be dropped and the record completed.
    const basenames = new Set(fileGroups.map(({ basename }) => basename));
    for (const basename of uploadsByBasename.keys()) {
      if (!basenames.has(basename)) {
        throw new BadRequestException(`Instrument has no file group '${basename}'`);
      }
    }
    // Not collected per group: an instrument stored with two groups of one basename checks the same files twice.
    return Object.values(uploads).flat();
  }
}
