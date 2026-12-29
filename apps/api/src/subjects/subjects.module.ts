import { Module } from '@nestjs/common';

import { StorageModule } from '@/storage/storage.module';

import { SubjectIdentificationService } from './subject-identification.service';
import { SubjectNamesService } from './subject-names.service';
import { SubjectsController } from './subjects.controller';
import { SubjectsService } from './subjects.service';

@Module({
  controllers: [SubjectsController],
  exports: [SubjectIdentificationService, SubjectsService],
  imports: [StorageModule],
  providers: [SubjectIdentificationService, SubjectNamesService, SubjectsService]
})
export class SubjectsModule {}
