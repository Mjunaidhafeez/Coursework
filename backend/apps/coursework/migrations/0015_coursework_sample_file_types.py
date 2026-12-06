import django.core.validators
from django.db import migrations, models

import apps.coursework.models


class Migration(migrations.Migration):
    dependencies = [
        ("coursework", "0014_optional_marks_sample_title"),
    ]

    operations = [
        migrations.AlterField(
            model_name="coursework",
            name="sample_file",
            field=models.FileField(
                blank=True,
                null=True,
                upload_to=apps.coursework.models.coursework_sample_path,
                validators=[
                    django.core.validators.FileExtensionValidator(
                        allowed_extensions=["pdf", "doc", "docx", "zip", "ppt", "pptx", "xlsx", "xls", "png", "jpg", "jpeg"]
                    )
                ],
            ),
        ),
    ]
