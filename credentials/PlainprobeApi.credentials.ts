import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class PlainprobeApi implements ICredentialType {
	name = 'plainprobeApi';

	displayName = 'Plainprobe (Apify Token) API';

	icon: Icon = { light: 'file:../icons/plainprobe.svg', dark: 'file:../icons/plainprobe.dark.svg' };

	documentationUrl =
		'https://github.com/Plainprobe/n8n-nodes-plainprobe?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Apify API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your own Apify token, from Apify Console > Settings > API & Integrations. A free account is enough to start.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.apify.com/v2',
			url: '/users/me',
		},
	};
}
