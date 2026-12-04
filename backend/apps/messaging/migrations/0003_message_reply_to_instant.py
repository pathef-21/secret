from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('flames', '0003_dailyinstant_file_data'),
        ('messaging', '0002_messageattachment_file_data'),
    ]

    operations = [
        migrations.AddField(
            model_name='message',
            name='reply_to_instant',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='chat_replies',
                to='flames.dailyinstant',
            ),
        ),
    ]
