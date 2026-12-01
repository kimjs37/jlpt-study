import { AuthModule } from "../auth/auth.module";
import { Module } from "@nestjs/common";
import { ProgressController } from "./progress.controller";
import { ProgressService } from "./progress.service";

@Module({ imports: [AuthModule], controllers: [ProgressController], providers: [ProgressService] })
export class ProgressModule {}
