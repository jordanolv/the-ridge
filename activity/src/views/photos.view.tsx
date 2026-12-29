import { Camera } from 'lucide-react';
import meta from '../../../src/features/activity/views/photos.view';
import { MyPhotos } from '../pages/MyPhotos';
import { defineView } from './view';

export default defineView(meta, Camera, ({ session, params, navigate }) => <MyPhotos session={session} params={params} navigate={navigate} />);
