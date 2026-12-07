import { Module } from "@nestjs/common";
import { ProgressModule } from "./modules/progress/progress.module";
import { VocabularyModule } from "./modules/vocabulary/vocabulary.module";
import { SuggestionsModule } from "./modules/suggestions/suggestions.module";

@Module({ imports: [ProgressModule, SuggestionsModule, VocabularyModule] })
export class AppModule {}
