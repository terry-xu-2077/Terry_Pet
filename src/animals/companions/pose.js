import {createPose} from '../../engine/pose.js';
import {Pose as channels} from '../cat/pose.js';

const rest=channels.rest();
rest.fx.tuck=0;
export const Pose=createPose(rest,['root.yaw','root.pitch','root.roll','head.yaw','tail.phase'],'tail');
