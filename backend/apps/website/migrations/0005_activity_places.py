from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("website", "0004_activity_gallery_images"),
    ]

    operations = [
        migrations.AddField(
            model_name="websiteactivity",
            name="places",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
